using System;
using System.IO;
using System.Linq;
class Test {
 static void Assert(bool a){if(!a)throw new Exception("Test failed");}
 static void Main(string[] args){
  string marker=Path.Combine(Core.Panel,"user-note.txt");
  string index=Path.Combine(Core.Panel,"index.html");
  if(args.Length==0){
   Core.Run(false,(n,s)=>Console.WriteLine(s));
   Assert(File.ReadAllText(index).Contains("5.1.1"));
   Assert(File.Exists(Path.Combine(Core.Panel,"META-INF","signatures.xml")));
   File.WriteAllText(marker,"preserve");
   bool refused=false;
   try{Core.Run(false,(n,s)=>{});}catch(IOException ex){refused=ex.Message.Contains(marker);}
   Assert(refused&&File.ReadAllText(marker)=="preserve");
   File.Delete(marker);
   File.WriteAllText(index,"4.4.0");
   var stamp=File.GetLastWriteTimeUtc(Path.Combine(Core.Bin,"ffmpeg.exe"));
   Core.Run(false,(n,s)=>{});
   Assert(File.ReadAllText(index).Contains("5.1.1"));
   Assert(stamp==File.GetLastWriteTimeUtc(Path.Combine(Core.Bin,"ffmpeg.exe")));
   Assert(File.Exists(Core.Reader)&&File.Exists(Core.RemoveExe));
   File.WriteAllText(index,"4.4.0");
   try{Core.Run(false,(n,s)=>{if(n==45)throw new OperationCanceledException();});}
   catch(OperationCanceledException){}
   Assert(File.ReadAllText(index)=="4.4.0");
   Core.Run(false,(n,s)=>{});
   Console.WriteLine("Clean / update / cancellation rollback OK");
  }else{
   File.WriteAllText(marker,"preserve");
   Core.Run(true,(n,s)=>{});
   Assert(!File.Exists(Core.Reader)&&!File.Exists(index)&&!File.Exists(Core.RemoveExe));
   Assert(File.ReadAllText(marker)=="preserve");
   Assert(Directory.GetFiles(Core.Bin).Length==0);
   File.Delete(marker);
   Console.WriteLine("Uninstall OK");
  }
 }
}
