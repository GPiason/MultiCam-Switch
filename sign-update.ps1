# PowerShell 7.4+ on the Windows release machine. Never commit the DPAPI file.
param([Parameter(Mandatory)][string]$KeyFile,[switch]$Initialize,[string]$Version,[string]$Notes)
$ErrorActionPreference='Stop'
$rsa=[Security.Cryptography.RSA]::Create(3072)
$path=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($KeyFile)
if ($path.StartsWith($PSScriptRoot+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Use a path outside this repository.'}
if($Initialize){
 $blob=[Security.Cryptography.ProtectedData]::Protect($rsa.ExportPkcs8PrivateKey(),$null,'CurrentUser')
 $f=[IO.File]::Open($path,'CreateNew')
 try{$f.Write($blob,0,$blob.Length)}finally{$f.Dispose()}
 $rsa.ExportSubjectPublicKeyInfoPem()
 return
}
if($Version -cnotmatch '^\d{1,5}\.\d{1,5}\.\d{1,5}$' -or !$Notes -or $Notes.Length -gt 600){throw 'Specify stable version and short release notes.'}
$bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,'CurrentUser')
$read=0
$rsa.ImportPkcs8PrivateKey($bytes,[ref]$read)
if(!(Get-Content "$PSScriptRoot/panel/update.js" -Raw).Replace([string][char]13,"").Contains($rsa.ExportSubjectPublicKeyInfoPem().Trim())){throw 'Wrong signing key'}
$exe=Get-Item -LiteralPath "$PSScriptRoot/build/MultiCam-Switch-$Version-Windows-x64.exe"
if($exe.VersionInfo.FileVersion -ne "$Version.0"){throw 'Wrong file version'}
$json=@{version=$Version;size=$exe.Length;sha256=(Get-FileHash $exe).Hash;notes=$Notes}|ConvertTo-Json -Compress
$data=[Text.Encoding]::UTF8.GetBytes($json)
$sig=$rsa.SignData($data,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
"<!-- mcs-v1 $([Convert]::ToBase64String($data)).$([Convert]::ToBase64String($sig)) -->"

