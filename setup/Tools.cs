using System;
using System.IO;
using System.IO.Compression;
using System.Net;

internal static partial class Core {
 const string ZipName="ffmpeg-9.0.2-full_build.zip";
 const string Url="https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/"+ZipName;
 const long PackageSize=257736868;
 const string PackageHash="759D0A9831C436A0EB331AD36F236C06CB04AAA0005DA46571F0E9D3D9206F6B";
 static readonly string[] ToolHashes={
 "589E50B766D251AFDF181DD664D40BD94407E200B019989FD7468C7D118A28D0",
 "02264DFA4F56BAAA31E443ECE8AA16D397F6B008200E7FD184D22B9009E75FD3",
 "8CEB4B9EE5ADEDDE47B31E975C1D90C73AD27B6B165A1DCD80C7C545EB65B903",
 "E7DB34704804ED8844E837714EEBBF843CA0A499555541DF9E47FA2CC033DCB1"
 };
 static bool ToolsInstalled(){
  for(int i=0;i<tools.Length;i++){
   string file=Path.Combine(Bin,tools[i]);
   Safe(file);
   if(!File.Exists(file)||Digest(file)!=ToolHashes[i])return false;
  }
  return true;
 }
 static void ValidatePackage(Stream input){
  if(input.Length!=PackageSize||Hash(input)!=PackageHash)
   throw new IOException("O pacote do FFmpeg não passou na verificação de integridade. Substitua "+ZipName+".");
  input.Position=0;
 }
 static string PrepareTools(Action<int,string> progress,out string temp){
  temp=null;
  if(ToolsInstalled())return null;
  string path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,ZipName);
  if(!File.Exists(path)){
   progress(12,"Baixando FFmpeg de Gyan (258 MB)");
   path=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N")+".zip");
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   var req=(HttpWebRequest)WebRequest.Create(Url);
   Uri proxy;
   if(Uri.TryCreate(Environment.GetEnvironmentVariable("HTTPS_PROXY"),UriKind.Absolute,out proxy)
      && proxy.Scheme==Uri.UriSchemeHttp)req.Proxy=new WebProxy(proxy);
   req.Timeout=60000;
   req.ReadWriteTimeout=60000;
   try{
    using(var response=req.GetResponse())
    using(var input=response.GetResponseStream())
    using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     temp=path;
     byte[] block=new byte[131072];
     int count,last=-1;
     while((count=input.Read(block,0,block.Length))>0){
      if(output.Position+count>PackageSize)throw new IOException("Tamanho do FFmpeg inesperado.");
      output.Write(block,0,count);
      int pct=(int)(100*output.Position/PackageSize);
      if(last!=pct)progress(12+pct/10,"Baixando FFmpeg de Gyan — "+pct+"%");
      last=pct;
     }
    }
   }catch(WebException ex){throw new IOException("Falha no download. Coloque "+ZipName+" ao lado do instalador e tente novamente. "+ex.Message,ex);}
  }
  progress(23,"Verificando o pacote do FFmpeg");
  using(var src=File.OpenRead(path))ValidatePackage(src);
  return path;
 }
 static void InstallTools(Change tx,string path){
  if(path==null){
   if(!ToolsInstalled())throw new IOException("O FFmpeg mudou. Reinicie a instalação.");
   return;
  }
  if(!Path.IsPathRooted(path)||path.StartsWith(@"\\")||path.Contains("\"")||
     !path.EndsWith(".zip",StringComparison.OrdinalIgnoreCase)||
     new DriveInfo(Path.GetPathRoot(path)).DriveType==DriveType.Network)
   throw new IOException("Use um arquivo ZIP local.");
  Safe(path);
  using(var input=File.OpenRead(path)){
   ValidatePackage(input);
   using(var archive=new ZipArchive(input,ZipArchiveMode.Read)){
    for(int i=0;i<tools.Length;i++){
     string key="ffmpeg-9.0.2-full_build/"+(i<2?"bin/":"")+tools[i];
     var entry=archive.GetEntry(key);
     if(entry==null)throw new IOException("Arquivo ausente: "+key);
     using(var src=entry.Open())tx.Add(Path.Combine(Bin,tools[i]),src,ToolHashes[i]);
    }
   }
  }
 }
}
