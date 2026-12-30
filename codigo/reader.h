#pragma once
#include <stdio.h>
#include <stdint.h>
#include <wchar.h>
#include <math.h>

struct Source {
    uint32_t magic, angle, w, h, num, den, count, reserve;
    uint64_t bytes;
    wchar_t path[1024];
};
static_assert(sizeof(Source)==2088,"Unexpected packing");
// Decoder preferences and status are local to the Windows profile.
enum Backend : unsigned { Auto=0, CPU=1, NVDEC=2, D3D=3, QSV=4 };
static Backend displayBackend(){
    DISPLAY_DEVICEW dev={};
    dev.cb=sizeof(dev);
    for(DWORD k=0;k<32 && EnumDisplayDevicesW(nullptr,k,&dev,0);++k){
        if(!(dev.StateFlags&DISPLAY_DEVICE_PRIMARY_DEVICE))continue;
        if(wcslen(dev.DeviceID)>=12){
            wchar_t vendor[]={dev.DeviceID[8],dev.DeviceID[9],dev.DeviceID[10],dev.DeviceID[11],0};
            if(!_wcsicmp(vendor,L"10DE"))return NVDEC;
            if(!_wcsicmp(vendor,L"8086"))return QSV;
        }
        return D3D;
    }
    return CPU;
}
static HANDLE localDecoderFile(bool write){
    wchar_t path[1024];
    DWORD n=GetEnvironmentVariableW(L"LOCALAPPDATA",path,950);
    if(!n||n>=950)return INVALID_HANDLE_VALUE;
    const wchar_t pref[]=LR"(\GPiason\DuoCam2\decoder.cfg)";
    const wchar_t stat[]=LR"(\GPiason\DuoCam2\decoder.last)";
    if(write)memcpy(path+n,stat,sizeof(stat));else memcpy(path+n,pref,sizeof(pref));
    return CreateFileW(path,write?GENERIC_WRITE:GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,
        nullptr,write?OPEN_ALWAYS:OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
}
static Backend preferredBackend(){
    HANDLE f=localDecoderFile(false);
    char c='0';DWORD len=0;
    if(f!=INVALID_HANDLE_VALUE){
        if(!ReadFile(f,&c,1,&len,nullptr)||len!=1)c='0';
        CloseHandle(f);
    }
    return c>='1'&&c<='4'?(Backend)(c-'0'):displayBackend();
}
static void reportBackend(Backend mode,bool fallback,bool error){
    HANDLE f=localDecoderFile(true);
    if(f==INVALID_HANDLE_VALUE)return;
    char status[]={(char)('0'+mode),error?'E':fallback?'F':'O'};
    DWORD written;
    WriteFile(f,status,2,&written,nullptr);
    CloseHandle(f);
}
struct Reader {
    Backend backend;
    bool fallback,reported;

    Source src;
    HANDLE pipe,child;
    int64_t next;
    SRWLOCK lock;
    char* cache[8];
    int64_t ids[8];
    unsigned slot,stream;
    int64_t cursor;
    unsigned tracks() const {return src.reserve&255;}
    unsigned channels(unsigned index) const {return ((src.reserve>>(7+index))&1)?1:2;}
    int rate() const {return (src.reserve&0x10000)?44100:48000;}
    int64_t samples() const {return (int64_t)((double)src.count*src.den*rate()/src.num+0.5);}
    void release(){
        backend=Auto;fallback=false;reported=false;
        stop();
        for(int i=0;i<8;i++)if(cache[i]){
            HeapFree(GetProcessHeap(),0,cache[i]);cache[i]=nullptr;
        }
    }
    bool valid(){
        if((src.reserve && ((src.reserve>>24)!=0x41 || !tracks() || tracks()>8)) || src.magic!=0x32435047 || src.angle>31 || src.w<16 || src.h<16 ||
           src.w>8192 || src.h>4320 || !src.num || !src.den || src.num>1000000 ||
           src.den>100000 || src.num/(double)src.den>240 || src.num<src.den ||
           !src.count || src.count>2147483647 || src.path[1023])return false;
        size_t n=wcslen(src.path);
        if(n<8 || src.path[1]!=':' || src.path[2]!='\\' ||
           _wcsicmp(src.path+n-4,L".mp4") || wcschr(src.path,'"') || wcschr(src.path+2,':'))return false;
        wchar_t root[]={src.path[0],':','\\',0};
        UINT type=GetDriveTypeW(root);
        if(type!=DRIVE_FIXED && type!=DRIVE_REMOVABLE)return false;
        WIN32_FILE_ATTRIBUTE_DATA attr={};
        return GetFileAttributesExW(src.path,GetFileExInfoStandard,&attr) &&
          !(attr.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT)) &&
          src.bytes==(((uint64_t)attr.nFileSizeHigh<<32)|attr.nFileSizeLow);
    }
    void stop(){
        if(pipe){CloseHandle(pipe);pipe=nullptr;}
        if(child){
            if(WaitForSingleObject(child,50)==WAIT_TIMEOUT)TerminateProcess(child,1);
            CloseHandle(child);child=nullptr;
        }
        next=-1;
    }
    bool start(int64_t frame,unsigned audio=0){
        stop();
        wchar_t FFPATH[1024];
        DWORD n=GetEnvironmentVariableW(L"ProgramFiles",FFPATH,760);
        if(n<3 || n>=760 || FFPATH[1]!=L':' || wcschr(FFPATH,L'"'))return false;
        const wchar_t tail[]=LR"(\GPiason\MultiCam Switch\bin\ffmpeg.exe)";
        memcpy(FFPATH+n,tail,sizeof(tail));
        wchar_t *cmd=(wchar_t*)HeapAlloc(GetProcessHeap(),0,8192); if(!cmd)return false;
        long long us=(long long)((double)frame*src.den*1000000.0/src.num);
        const wchar_t* accel=backend==NVDEC?L"-hwaccel cuda -hwaccel_output_format cuda":
            backend==QSV?L"-hwaccel qsv -hwaccel_output_format qsv":
            backend==D3D?L"-hwaccel d3d11va -hwaccel_output_format d3d11":L"-hwaccel none";
        const wchar_t* transfer=backend>CPU?L"hwdownload,format=nv12,format=yuv420p,":L"";
        if(audio){
            us=(long long)((double)frame*1000000.0/rate()+0.5);
            if(_snwprintf(cmd,4096,L"\"%ls\" -nostdin -v error -protocol_whitelist file -ss %I64dus -threads 1 -f mov -i \"%ls\" -map 0:a:%u -vn -sn -dn -ar %d -ac %u -af apad -t 86400 -f f32le pipe:1",FFPATH,us,src.path,audio-1,rate(),channels(audio))<0){HeapFree(GetProcessHeap(),0,cmd);return false;}
        }else if(_snwprintf(cmd,4096,L"\"%ls\" -nostdin -v error -protocol_whitelist file -ss %I64dus %ls -threads 4 -f mov -i \"%ls\" -map 0:v:%u -an -sn -dn -vf %lsscale=%u:%u:flags=bilinear,vflip -fps_mode passthrough -pix_fmt bgra -threads 1 -f rawvideo pipe:1",FFPATH,us,accel,src.path,src.angle,transfer,src.w,src.h)<0){HeapFree(GetProcessHeap(),0,cmd);return false;}
        SECURITY_ATTRIBUTES sa={sizeof(sa),nullptr,TRUE};
        HANDLE out=nullptr;
        if(!CreatePipe(&pipe,&out,&sa,audio?262144:4*1024*1024)){HeapFree(GetProcessHeap(),0,cmd);return false;}
        SetHandleInformation(pipe,HANDLE_FLAG_INHERIT,0);
        HANDLE nul=CreateFileW(L"NUL",GENERIC_READ|GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE,&sa,OPEN_EXISTING,0,nullptr);
        STARTUPINFOEXW si={};
        si.StartupInfo.cb=sizeof(si);
        si.StartupInfo.dwFlags=STARTF_USESTDHANDLES;
        si.StartupInfo.hStdOutput=out;si.StartupInfo.hStdInput=si.StartupInfo.hStdError=nul;
        SIZE_T size=0;InitializeProcThreadAttributeList(nullptr,1,0,&size);
        si.lpAttributeList=(LPPROC_THREAD_ATTRIBUTE_LIST)HeapAlloc(GetProcessHeap(),0,size);
        HANDLE handles[]={out,nul};
        PROCESS_INFORMATION pi={};
        BOOL ok=FALSE;
        if(si.lpAttributeList && InitializeProcThreadAttributeList(si.lpAttributeList,1,0,&size)){
            if(UpdateProcThreadAttribute(si.lpAttributeList,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,handles,sizeof(handles),nullptr,nullptr))
                ok=CreateProcessW(FFPATH,cmd,nullptr,nullptr,TRUE,CREATE_NO_WINDOW|EXTENDED_STARTUPINFO_PRESENT,nullptr,nullptr,&si.StartupInfo,&pi);
            DeleteProcThreadAttributeList(si.lpAttributeList);
        }
        if(si.lpAttributeList)HeapFree(GetProcessHeap(),0,si.lpAttributeList);
        CloseHandle(out);CloseHandle(nul);HeapFree(GetProcessHeap(),0,cmd);
        if(!ok){stop();return false;}
        CloseHandle(pi.hThread);child=pi.hProcess;next=frame;return true;
    }
    bool audio(imImportAudioRec7 *a){
        if(!stream || stream>tracks() || !a->buffer || !a->buffer[0])return false;
        unsigned ch=channels(stream);
        if(ch==2&&!a->buffer[1])return false;
        int64_t pos=a->position<0?cursor:a->position;
        if(pos<0||pos>samples()||a->size>16777216)return false;
        if(!child || next!=pos){
            int64_t pre=pos>rate()/2?rate()/2:pos;
            if(!start(pos-pre,stream))return false;
        }
        float block[512];
        ULONGLONG until=GetTickCount64()+20000;
        while(next<pos+a->size){
            int64_t remain=(next<pos?pos:pos+a->size)-next;
            unsigned frames=remain>256?256:(unsigned)remain;
            DWORD need=frames*ch*sizeof(float),done=0;
            while(done<need){
                DWORD avail=0,got=0;
                if(GetTickCount64()>until||!PeekNamedPipe(pipe,nullptr,0,nullptr,&avail,nullptr)){stop();return false;}
                if(!avail){Sleep(1);continue;}
                if(!ReadFile(pipe,((char*)block)+done,need-done,&got,nullptr)||!got){stop();return false;}
                done+=got;
            }
            if(next>=pos)for(unsigned j=0;j<frames;j++)for(unsigned c=0;c<ch;c++)
                a->buffer[c][next-pos+j]=next+j<samples()?block[j*ch+c]:0;
            next+=frames;
        }
        cursor=next;return true;
    }
    bool read(int64_t frame,char* data,int stride){
        if(frame<0||frame>=src.count||stride<(int)src.w*4||!data)return false;
        if(backend==Auto)backend=preferredBackend();
        bool ok=decode(frame,data,stride);
        if(!ok && backend>CPU){
            // Discard partial frames, then seek directly to the requested frame on CPU.
            stop();backend=CPU;fallback=true;reported=false;
            ok=decode(frame,data,stride);
        }
        if(!reported){reportBackend(backend,fallback,!ok);reported=ok;}
        return ok;
    }
    bool decode(int64_t frame,char* data,int stride){
        if(frame<0 || frame>=src.count || stride<(int)src.w*4)return false;
        DWORD row=src.w*4,bytes=row*src.h;
        unsigned slots=67108864/bytes;
        if(slots>8)slots=8;
        for(unsigned i=0;i<slots;i++)if(cache[i] && ids[i]==frame){
            if(stride==(int)row)memcpy(data,cache[i],bytes);
            else for(unsigned y=0;y<src.h;y++)memcpy(data+(size_t)y*stride,cache[i]+y*row,row);
            return true;
        }
        if((!child || next>frame || frame-next>16) && !start(frame))return false;
        ULONGLONG until=GetTickCount64()+(backend>CPU?5000:20000);
        while(next<=frame){
            DWORD total=src.w*src.h*4,done=0;
            while(done<total){
                DWORD avail=0,got=0;
                if(GetTickCount64()>until || !PeekNamedPipe(pipe,nullptr,0,nullptr,&avail,nullptr)){stop();return false;}
                if(!avail){Sleep(1);continue;}
                DWORD line=src.w*4, offset=done%line;
                DWORD ask=(stride==(int)line)?total-done:line-offset;
                if(!ReadFile(pipe,data+(size_t)(done/line)*stride+offset,ask<avail?ask:avail,&got,nullptr)||!got){stop();return false;}
                done+=got;
            }
            if(slots){
                unsigned i=slot++%slots;
                if(!cache[i])cache[i]=(char*)HeapAlloc(GetProcessHeap(),0,bytes);
                if(cache[i]){
                    ids[i]=next;
                    if(stride==(int)row)memcpy(cache[i],data,bytes);
                    else for(unsigned y=0;y<src.h;y++)memcpy(cache[i]+y*row,data+(size_t)y*stride,row);
                }
            }
            ++next;
        }
        return true;
    }
};

