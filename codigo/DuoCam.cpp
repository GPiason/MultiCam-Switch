#include "headers.h"
#include "PrSDKMALErrors.h"
#include "reader.h"

static const int kind=0x47504432;
static int render(imStdParms* std,imSourceVideoRec* f){
    if(!f || !f->inPrivateData || !f->inFrameFormats || !f->outFrame)return imOtherErr;
    Reader* r=(Reader*)f->inPrivateData;
    SPBasicSuite* suites=std->piSuites->utilFuncs->getSPBasicSuite();
    if(!suites)return imOtherErr;
    const PrSDKPPixCreatorSuite *create=nullptr;
    const PrSDKPPixSuite *pixels=nullptr;
    const PrSDKTimeSuite *clock=nullptr;
    int result=imOtherErr;
    suites->AcquireSuite(kPrSDKPPixCreatorSuite,1,(const void**)&create);
    suites->AcquireSuite(kPrSDKPPixSuite,1,(const void**)&pixels);
    suites->AcquireSuite(kPrSDKTimeSuite,kPrSDKTimeSuiteVersion,(const void**)&clock);
    if(create && pixels && clock){
        PrTime ticks=0;clock->GetTicksPerSecond(&ticks);
        int w=r->src.w,h=r->src.h;
        imFrameFormat &fmt=f->inFrameFormats[0];
        if(ticks>0 && (!fmt.inFrameWidth || (fmt.inFrameWidth==w && fmt.inFrameHeight==h))){
            fmt.inFrameWidth=w;fmt.inFrameHeight=h;
            prRect rect;prSetRect(&rect,0,0,w,h);
            PPixHand pic=nullptr;
            if(!create->CreatePPix(&pic,PrPPixBufferAccess_ReadWrite,PrPixelFormat_BGRA_4444_8u,&rect) && pic){
                char* data=nullptr;csSDK_int32 stride=0;
                if(!pixels->GetPixels(pic,PrPPixBufferAccess_ReadWrite,&data) && data && !pixels->GetRowBytes(pic,&stride)){
                    int64_t n=(int64_t)(0.5+(double)f->inFrameTime*r->src.num/ticks/r->src.den);
                    AcquireSRWLockExclusive(&r->lock);
                    bool ok=r->read(n,data,stride);
                    ReleaseSRWLockExclusive(&r->lock);
                    if(ok){*f->outFrame=pic;result=imNoErr;}
                }
                if(result!=imNoErr)pixels->Dispose(pic);
            }
        }
    }
    if(clock)suites->ReleaseSuite(kPrSDKTimeSuite,kPrSDKTimeSuiteVersion);
    if(pixels)suites->ReleaseSuite(kPrSDKPPixSuite,1);
    if(create)suites->ReleaseSuite(kPrSDKPPixCreatorSuite,1);
    return result;
}
extern "C" __declspec(dllexport) PREMPLUGENTRY xImportEntry(csSDK_int32 selector,imStdParms* std,void* a,void* b){
    switch(selector){
    case imInit:{
        auto info=(imImportInfoRec*)a;
        info->hasSetup=0;info->canSave=0;info->canDelete=0;info->canTrim=0;
        info->keepLoaded=0;info->dontCache=0;return imIsCacheable;
    }
    case imGetSupports8:return malSupports8;
    case imShutdown:return imNoErr;
    case imGetIndFormat:{
        if(a)return imBadFormatIndex;
        auto f=(imIndFormatRec*)b;f->filetype=kind;
        f->flags=xfCanOpen|xfCanImport|xfCanReplace|xfIsMovie;
        memcpy(f->FormatName,"GPiason DuoCam",15);
        memcpy(f->FormatShortName,"DuoCam",7);
        memcpy(f->PlatformExtension,"gpc\0",5);return imNoErr;
    }
    case imGetPrefs8:((imGetPrefsRec*)b)->prefsLength=0;return imNoErr;
    case imOpenFile8:{
        auto o=(imFileOpenRec8*)b;
        HANDLE file=CreateFileW((const wchar_t*)o->fileinfo.filepath,GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,0,nullptr);
        if(file==INVALID_HANDLE_VALUE)return imBadFile;
        LARGE_INTEGER size;DWORD count=0;Source src={};
        if(!GetFileSizeEx(file,&size)||size.QuadPart!=sizeof(src)||!ReadFile(file,&src,sizeof(src),&count,nullptr)||count!=sizeof(src)){
            CloseHandle(file);return imBadFile;
        }
        Reader *r=(Reader*)o->privatedata;
        if(!r)r=(Reader*)HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(Reader));
        if(!r){CloseHandle(file);return imOtherErr;}
        r->release();r->src=src;r->stream=o->inStreamIdx;r->cursor=0;
        if(!r->valid()){
            if(!o->privatedata)HeapFree(GetProcessHeap(),0,r);
            CloseHandle(file);return imBadFile;
        }
        o->privatedata=r;o->fileinfo.filetype=kind;
        o->fileinfo.fileref=*(imFileRef*)a=file;return imNoErr;
    }
    case imQuietFile:case imCloseFile:{
        Reader *r=(Reader*)b;
        if(r){
            AcquireSRWLockExclusive(&r->lock);r->release();ReleaseSRWLockExclusive(&r->lock);
            if(selector==imCloseFile)HeapFree(GetProcessHeap(),0,r);
        }
        if(a && *(HANDLE*)a && *(HANDLE*)a!=INVALID_HANDLE_VALUE){
            CloseHandle(*(HANDLE*)a);*(HANDLE*)a=INVALID_HANDLE_VALUE;
        }
        return imNoErr;
    }
    case imGetInfo8:{
        auto f=(imFileInfoRec8*)b;
        if(!f->privatedata)return imBadFile;
        Source &s=((Reader*)f->privatedata)->src;
        Reader *r=(Reader*)f->privatedata;
        if(r->tracks()){
            if((unsigned)f->streamIdx>r->tracks())return imBadStreamIndex;
            f->streamsAsComp=0;
            if(f->streamIdx){
                f->hasVideo=0;f->hasAudio=1;f->accessModes=kRandomAccessImport;
                f->audInfo.numChannels=r->channels(f->streamIdx);
                f->audInfo.sampleRate=(float)r->rate();
                f->audInfo.sampleType=kPrAudioSampleType_32BitFloat;
                f->audDuration=r->samples();
                return (unsigned)f->streamIdx<r->tracks()?imIterateStreams:imNoErr;
            }
        }
        f->hasVideo=1;f->hasAudio=0;f->accessModes=kRandomAccessImport;
        f->vidScale=s.num;f->vidSampleSize=s.den;f->vidDurationInFrames=s.count;
        f->vidDuration=(uint64_t)s.count*s.den<=2147483647?(int)(s.count*s.den):2147483647;
        auto &v=f->vidInfo;v.imageWidth=s.w;v.imageHeight=s.h;v.depth=32;
        v.pixelAspectNum=v.pixelAspectDen=1;v.alphaType=alphaNone;v.fieldType=0;
        v.subType=PrPixelFormat_BGRA_4444_8u;v.supportsGetSourceVideo=1;v.supportsAsyncIO=0;
        return r->tracks()?imIterateStreams:imNoErr;
    }
    case imImportAudio7:{
        auto aRec=(imImportAudioRec7*)b;
        if(!aRec||!aRec->privateData)return imOtherErr;
        auto r=(Reader*)aRec->privateData;
        AcquireSRWLockExclusive(&r->lock);
        bool ok=r->audio(aRec);
        ReleaseSRWLockExclusive(&r->lock);
        return ok?imNoErr:imOtherErr;
    }
    case imGetIndPixelFormat:
        if(a)return imBadFormatIndex;
        ((imIndPixelFormatRec*)b)->outPixelFormat=PrPixelFormat_BGRA_4444_8u;return imNoErr;
    case imGetPreferredFrameSize:{
        auto p=(imPreferredFrameSizeRec*)a;
        if(p->inIndex||!p->inPrivateData)return imOtherErr;
        auto r=(Reader*)p->inPrivateData;p->outWidth=r->src.w;p->outHeight=r->src.h;return imNoErr;
    }
    case imGetSourceVideo:return render(std,(imSourceVideoRec*)b);
    default:return imUnsupported;
    }
}
