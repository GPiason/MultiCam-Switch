// MultiCam Switch 3.3.1 - .NET Framework 4.x, Windows x64.
// The CEP panel owns the two pipes. No keyboard hook, file access or network.
using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal sealed partial class MultiCamKeys : NativeWindow, IDisposable {
    [DllImport("user32.dll",SetLastError=true)] static extern bool RegisterHotKey(IntPtr hwnd, int id, int modifiers, int vk);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd, int id);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flag);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)]
    struct GuiInfo {
        public int size, flags;
        public IntPtr active, focus, capture, menu, moving, caret;
        public int left, top, right, bottom;
    }
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GuiInfo info);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder s, int size);
    const int WM_HOTKEY=0x0312, NO_REPEAT=0x4000;
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
    readonly StreamWriter output;
    readonly StreamReader input;
    readonly Queue<string> queue=new Queue<string>();
    readonly Dictionary<int,int> registered=new Dictionary<int,int>();
    Dictionary<int,int> requested=new Dictionary<int,int>();
    bool active;
    int revision, nextId=1;
    int lastPid=-1;
    bool isPremiere;
    volatile bool closed;
    readonly Stopwatch keepAlive=Stopwatch.StartNew();

    internal static bool PremiereName(string name) {
        return String.Equals(name,"Adobe Premiere Pro",StringComparison.OrdinalIgnoreCase) ||
               String.Equals(name,"Adobe Premiere Pro (Beta)",StringComparison.OrdinalIgnoreCase) ||
               String.Equals(name,"Adobe Premiere",StringComparison.OrdinalIgnoreCase) ||
               String.Equals(name,"Adobe Premiere (Beta)",StringComparison.OrdinalIgnoreCase);
    }
    bool Foreground(bool force) {
#if TESTS
        if (testScope.HasValue) return testScope.Value;
#endif
        IntPtr h=GetForegroundWindow();
        if (h==IntPtr.Zero || !IsWindowEnabled(h) || !IsWindowEnabled(GetAncestor(h,3))) return false;
        int pid;
        uint thread=GetWindowThreadProcessId(h,out pid);
        if (thread==0 || pid<=0) return false;
        if(force || pid!=lastPid) {
            lastPid=pid;
            isPremiere=false;
            try { using(Process p=Process.GetProcessById(pid)) isPremiere=PremiereName(p.ProcessName); }
            catch(ArgumentException) { lastPid=-1; }
            catch(InvalidOperationException) { lastPid=-1; }
            catch(System.ComponentModel.Win32Exception) { lastPid=-1; }
        }
        if (!isPremiere) return false;
        StringBuilder cls=new StringBuilder(96);
        // Ignore standard text controls, native menus and window drags.
        // Custom Premiere controls need not expose a native caret.
        GuiInfo info=new GuiInfo { size=Marshal.SizeOf(typeof(GuiInfo)) };
        if(GetGUIThreadInfo(thread,ref info)) {
            if(info.caret!=IntPtr.Zero || (info.flags & 0x1e)!=0)return false;
            if(info.focus!=IntPtr.Zero && GetClassName(info.focus,cls,cls.Capacity)>0) {
                string type=cls.ToString();
                if(type.Equals("Edit",StringComparison.OrdinalIgnoreCase) ||
                   type.StartsWith("RichEdit",StringComparison.OrdinalIgnoreCase))return false;
            }
        }
        return GetClassName(h,cls,cls.Capacity)>0 && cls.ToString()!="#32770";
    }
    internal static bool Allowed(int mods,int vk) {
        if(mods<0 || mods>7 || ((vk==115 || vk==32) && (mods&1)!=0) ||
           (vk==46 && (mods&3)==3) || vk==123)return false;
        return (vk==8 && mods!=0) || vk==13 || (vk>=32 && vk<=40) || vk==45 || vk==46 ||
               (vk>=48 && vk<=57) || (vk>=65 && vk<=90) || (vk>=96 && vk<=135) ||
               (vk>=186 && vk<=194) || (vk>=219 && vk<=223) || vk==226;
    }
    internal static bool Parse(string payload,out Dictionary<int,int> next) {
        next=new Dictionary<int,int>();
        if(payload.Length==0)return true;
        if(payload.Length>512)return false;
        foreach(string tuple in payload.Split(';')) {
            string[] f=tuple.Split(',');
            int slot,mods,vk;
            if(f.Length!=3 || !Int32.TryParse(f[0],out slot) || !Int32.TryParse(f[1],out mods) ||
               !Int32.TryParse(f[2],out vk) || slot<0 || slot>31 || !Allowed(mods,vk)) return false;
            int key=mods | (vk<<16);
            if(next.ContainsKey(slot) || next.ContainsValue(key)) return false;
            next.Add(slot,key);
        }
        return true;
    }
    void Send(string value) {
        try { output.WriteLine(value); }
        catch(IOException) { closed=true; }
    }
    void Release() {
        foreach(int id in registered.Keys) UnregisterHotKey(Handle,id);
        registered.Clear();
        active=false;
    }
    void UpdateScope() {
        bool enable=!closed && requested.Count>0 && keepAlive.ElapsedMilliseconds<5500 && Foreground(false);
        if(enable==active)return;
        if(!enable) { Release(); Send("IDLE|"+revision); return; }
        active=true;
        List<string> failed=new List<string>();
        foreach(KeyValuePair<int,int> pair in requested) {
            if(nextId>=0xbfff)nextId=1;
            int id=nextId++;
            if(RegisterHotKey(Handle,id,(pair.Value&7)|NO_REPEAT,pair.Value>>16))registered.Add(id,pair.Key);
            else failed.Add(pair.Key+":"+Marshal.GetLastWin32Error());
        }
        Send("ACTIVE|"+revision+"|"+String.Join(",",failed.ToArray()));
    }
    protected override void WndProc(ref Message msg) {
        if(msg.Msg==WM_HOTKEY) {
            int slot;
            if(!closed && active && keepAlive.ElapsedMilliseconds<5500 &&
               registered.TryGetValue(msg.WParam.ToInt32(),out slot) &&
               requested[slot]==(msg.LParam.ToInt32() & 0xffff0007) && Foreground(true))
                Send("KEY|"+revision+"|"+slot);
            return;
        }
        base.WndProc(ref msg);
    }
    void ReadCommands() {
        try {
            while(!closed) {
                string line=input.ReadLine();
                if(line==null || line=="QUIT" || line.Length>600)break;
                lock(queue) {
                    if(queue.Count>=64)break;
                    queue.Enqueue(line);
                }
            }
        } catch(IOException) {}
        finally { closed=true; }
    }
    void Tick(object source,EventArgs e) {
        if(closed) { Release(); Application.ExitThread(); return; }
        string[] todo;
        lock(queue) { todo=queue.ToArray(); queue.Clear(); }
        foreach(string line in todo) {
            if(line=="PING") { keepAlive.Restart(); continue; }
            Release();
            requested.Clear();
            string[] args=line.Split('|');
            int rev;
            Dictionary<int,int> next;
            if(args.Length!=3 || args[0]!="SET" || !Int32.TryParse(args[1],out rev) ||
               rev<=revision || !Parse(args[2],out next)) { Send("ERROR"); continue; }
            revision=rev;
            requested=next;
            keepAlive.Restart();
            Send("SET|"+rev+"|"+requested.Count);
        }
        UpdateScope();
    }
    MultiCamKeys() {
        input=new StreamReader(Console.OpenStandardInput(),Encoding.UTF8);
        output=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false));
        output.AutoFlush=true;
        CreateHandle(new CreateParams { Caption="MultiCam Switch",Parent=new IntPtr(-3) });
        timer.Interval=60;
        timer.Tick+=Tick;
    }
    void Run() {
        Send("READY|1");
        new Thread(ReadCommands) { IsBackground=true }.Start();
        timer.Start();
        Application.Run();
    }
    public void Dispose() {
        closed=true;
        timer.Dispose();
        Release();
        DestroyHandle();
        output.Dispose();
    }
    [STAThread] static int Main() {
        try { using(MultiCamKeys app=new MultiCamKeys()) app.Run(); return 0; }
        catch(Exception) { return 1; }
    }
}
