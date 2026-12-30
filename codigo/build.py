import subprocess as sp,sys,os,shlex,pathlib
z,h,name=sys.argv[1:4]
args=sp.run([z,"cc","-###","-std=c++17","-D_WINDOWS","-DMSWindows","-fms-extensions","-Wno-macro-redefined","-I",h,"-O2","-fno-stack-protector","-fno-sanitize=all","-fno-exceptions","-fno-rtti","-c",name+".cpp","-o",name+".obj"],capture_output=True,text=True)
cmd=shlex.split(next(line for line in args.stderr.splitlines() if '"-triple"' in line))
cmd[cmd.index("-o")+1]=name+".obj"
cmd+=["-fno-temp-file"]
sp.check_call(cmd)
sp.check_call([z,"lld-link","/dll","/noentry","/nodefaultlib","/out:"+name+".prm",name+".obj"]+(["duo.res"] if name=="DuoCam" else [])+[str(x) for x in pathlib.Path().glob("*.lib") if x.stem in ['kernel32','msvcrt','user32']])
