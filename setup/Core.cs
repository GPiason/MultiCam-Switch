using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Reflection;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using Microsoft.Win32;

internal static partial class Core {
 public const string Version="5.1.0";
 public const string Product="MultiCam Switch";
 const string Arp=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\GPiason.MultiCamSwitch";
 const string Csxs=@"Software\Adobe\CSXS.12";
 static readonly string[] panelFiles={"index.html","panel.js","update.js","audio.js","backup.js","host.jsx","keys.js","markers.js","media.js","MultiCamKeys.exe","previews.js","proxy.js","relink.js","shorts.js",@"CSXS\manifest.xml",@"META-INF\signatures.xml","mimetype"};
 static readonly string[] tools={"ffmpeg.exe","ffprobe.exe","LICENSE","README.txt"};
 #if TEST
 internal static readonly string Lab=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"laboratorio");
 static string ProgramRoot=Path.Combine(Lab,"Program Files");
 static string AppData=Path.Combine(Lab,"Perfil");
 #else
 static string ProgramRoot=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
 static string AppData=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
 #endif
 internal static string Panel=Path.Combine(AppData,@"Adobe\CEP\extensions\br.gpiason.duocam");
 internal static string Home=Path.Combine(ProgramRoot,@"GPiason\MultiCam Switch");
 internal static string Reader=Path.Combine(ProgramRoot,@"Adobe\Common\Plug-ins\7.0\MediaCore\GPiason\DuoCam.prm");
 internal static string RemoveExe=Path.Combine(Home,"Desinstalar.exe");
 internal static string Bin=Path.Combine(Home,"bin");
 internal static bool Installed {get{return File.Exists(Path.Combine(Panel,"CSXS","manifest.xml"));}}
 internal static bool DebugOn(){
 #if TEST
 return true;
 #else
 return Convert.ToString(Registry.GetValue(@"HKEY_CURRENT_USER\"+Csxs,"PlayerDebugMode",null))=="1";
 #endif
 }
 static string Hash(Stream s){
  using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(s)).Replace("-","");
 }
 static string Digest(string file){using(var s=File.OpenRead(file))return Hash(s);}
 static Stream Resource(string name){
  Stream s=Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
  if(s==null)throw new IOException("Componente ausente: "+name);
  return s;
 }
 static void Safe(string file){
  if(!Path.IsPathRooted(file))throw new IOException("Destino inválido.");
  string dir=Path.GetDirectoryName(file);
  for(DirectoryInfo d=new DirectoryInfo(dir);d!=null;d=d.Parent)
   if(d.Exists&&(d.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("Pasta redirecionada: "+d.FullName);
  if(File.Exists(file)&&(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)throw new IOException("Arquivo redirecionado: "+file);
 }
 sealed class Change:IDisposable{
  internal List<string> files=new List<string>(),backup=new List<string>(),staged=new List<string>();
  int count=0;bool complete=false;
  public void Add(string dest,Stream source,string hash){
   Safe(dest);
   if(source==null&&!File.Exists(dest))return;
   if(source!=null&&File.Exists(dest)&&Digest(dest)==hash)return;
   Directory.CreateDirectory(Path.GetDirectoryName(dest));
   string id=Guid.NewGuid().ToString("N");
   string temp=source==null?null:dest+"."+id+".new";
   files.Add(dest);backup.Add(File.Exists(dest)?dest+"."+id+".bak":null);staged.Add(temp);
   if(temp!=null){
    using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None))source.CopyTo(f);
    if(Digest(temp)!=hash)throw new IOException("Verificação falhou: "+Path.GetFileName(dest));
   }
  }
  public void Apply(){
   for(int i=0;i<files.Count;i++){
    if(backup[i]!=null)File.Move(files[i],backup[i]);
    count=i+1;
    if(staged[i]!=null)File.Move(staged[i],files[i]);
   }
  }
  public void Commit(){complete=true;}
  public void Dispose(){
   if(!complete)for(int i=count-1;i>=0;i--){
    if(staged[i]!=null&&!File.Exists(staged[i])&&File.Exists(files[i]))File.Delete(files[i]);
    if(backup[i]!=null)File.Move(backup[i],files[i]);
   }
   for(int i=0;i<files.Count;i++){
    string f=complete?backup[i]:staged[i];if(f==null)continue;
    try{File.Delete(f);}catch(IOException){Later(f);}catch(UnauthorizedAccessException){Later(f);}
   }
  }
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool MoveFileEx(string from,string to,int flags);
 static void Later(string file){
 #if !TEST
 if(new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
  MoveFileEx(file,null,4);
 #endif
 }
 static void AddZip(Change tx,string zip,string dir,string[] names){
  using(var stream=Resource(zip))
  using(var z=new ZipArchive(stream,ZipArchiveMode.Read)){
   foreach(string rel in names){
    string key=rel.Replace('\\','/');
    var entry=z.GetEntry(key);
    if(entry==null)throw new IOException("Pacote incompleto: "+key);
    using(var src=entry.Open())tx.Add(Path.Combine(dir,rel),src,Hashes.All[zip+"/"+key]);
   }
  }
 }
 static void Component(Change tx,string name,string dest){
  using(var src=Resource(name))tx.Add(dest,src,Hashes.All[name]);
 }
 internal static void Closed(){
 #if !TEST
  foreach(string name in new[]{"Adobe Premiere Pro","Adobe Premiere Pro (Beta)","Adobe Premiere","Adobe Premiere (Beta)","Adobe Media Encoder","AfterFX","MultiCamKeys","DuoCam"}){
   foreach(var proc in Process.GetProcessesByName(name)){proc.Dispose();throw new IOException("Feche "+name+" e tente novamente.");}
  }
 #endif
 }
 static void VerifyTools(){
  foreach(string name in new[]{"ffmpeg.exe","ffprobe.exe"}){
   var start=new ProcessStartInfo(Path.Combine(Bin,name),"-version");
   start.WorkingDirectory=Bin;start.UseShellExecute=false;start.CreateNoWindow=true;
   using(var p=Process.Start(start)){
    if(!p.WaitForExit(18000)){p.Kill();throw new IOException(name+" não respondeu.");}
    if(p.ExitCode!=0)throw new IOException("Falha ao verificar "+name);
   }
  }
 }
 internal static void Machine(bool remove,string archive){
 #if !TEST
  if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))throw new UnauthorizedAccessException();
 #endif
  Closed();
  using(var tx=new Change()){
   if(remove){
    foreach(var f in tools)tx.Add(Path.Combine(Bin,f),null,null);
    tx.Add(Reader,null,null);tx.Add(RemoveExe,null,null);
   }else{
    InstallTools(tx,archive);
    Component(tx,"reader",Reader);
    Component(tx,"uninstaller",RemoveExe);
   }
   tx.Apply();if(!remove)VerifyTools();tx.Commit();
  }
 }
 static void RunElevated(bool remove,string archive){
 #if TEST
 Machine(remove,archive);
 #else
 var psi=new ProcessStartInfo(Assembly.GetExecutingAssembly().Location,remove?"/remove-machine":"/install-machine"+(archive==null?"":" \""+archive+"\""));
 psi.UseShellExecute=true;psi.Verb="runas";psi.WorkingDirectory=Environment.SystemDirectory;
 using(var proc=Process.Start(psi)){
  proc.WaitForExit();
  if(proc.ExitCode!=0)throw new IOException("A etapa de administrador não foi concluída.");
 }
 #endif
 }
 static void Register(bool remove){
 #if !TEST
 if(remove){
   using(var old=Registry.CurrentUser.OpenSubKey(Arp)){
    if(old!=null&&Convert.ToString(old.GetValue("EnabledByMCS"))=="1"&&DebugOn()){
     using(var k=Registry.CurrentUser.OpenSubKey(Csxs,true)){
      if(k!=null){
       string before=Convert.ToString(old.GetValue("PreviousDebug",""));
       if(before=="")k.DeleteValue("PlayerDebugMode",false);else k.SetValue("PlayerDebugMode",before);
      }
     }
    }
   }
   Registry.CurrentUser.DeleteSubKey(Arp,false);return;
 }
 using(var key=Registry.CurrentUser.CreateSubKey(Arp)){
  key.SetValue("DisplayName",Product);key.SetValue("DisplayVersion",Version);
  key.SetValue("Publisher","GPiason");key.SetValue("InstallLocation",Home);
  key.SetValue("DisplayIcon",RemoveExe+",0");key.SetValue("UninstallString","\""+RemoveExe+"\"");
  key.SetValue("NoModify",1);key.SetValue("NoRepair",1);key.SetValue("EstimatedSize",448000);

 }
 #endif
 }
 internal static void Run(bool remove,Action<int,string> progress){
  if(!Environment.Is64BitProcess||Environment.OSVersion.Platform!=PlatformID.Win32NT)throw new IOException("Use o Windows x64.");
  Closed();progress(10,"Conferindo a instalação");
  if(!remove&&new DriveInfo(Path.GetPathRoot(ProgramRoot)).AvailableFreeSpace<1000000000L)
    throw new IOException("Libere pelo menos 1 GB no disco de instalação.");
  if(!remove&&Directory.Exists(Panel)){
   var allowed=new HashSet<string>(panelFiles,StringComparer.OrdinalIgnoreCase);
   var pending=new Stack<string>();pending.Push(Panel);
   while(pending.Count>0){
    string folder=pending.Pop();
    Safe(Path.Combine(folder,"index.html"));
    foreach(string file in Directory.GetFiles(folder)){
     string rel=file.Substring(Panel.Length+1);
     if(!allowed.Contains(rel))throw new IOException("Mova este arquivo para fora do painel antes de atualizar para preservar a assinatura: "+file);
    }
    foreach(string dir in Directory.GetDirectories(folder))pending.Push(dir);
   }
  }
  string temp=null;
  try{
  string archive=remove?null:PrepareTools(progress,out temp);
  using(var tx=new Change()){
   if(remove){foreach(string name in panelFiles)tx.Add(Path.Combine(Panel,name),null,null);}
   else AddZip(tx,"panel",Panel,panelFiles);
   progress(25,"Preparando o painel");tx.Apply();
   progress(45,remove?"Removendo o leitor e as ferramentas":"Instalando e verificando o leitor e o FFmpeg");
   RunElevated(remove,archive);
   tx.Commit();
  }
  }finally{if(temp!=null)try{File.Delete(temp);}catch(IOException){}catch(UnauthorizedAccessException){}}
  progress(92,"Atualizando o registro de aplicativos");Register(remove);
  progress(100,"Concluído");
 }
}
