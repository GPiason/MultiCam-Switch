// Run from the package root, with Premiere closed. Uses disabled bindings and a short-lived test chord.
'use strict';
const assert = require('assert');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const file = path.resolve('panel/MultiCamKeys.exe');

function check(eof) {
  return new Promise((resolve,reject)=>{
    const proc = spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    const lines=[];
    const stop=setTimeout(()=>{proc.kill();reject(Error('Tempo excedido.'));},5000);
    proc.on('error',reject);
    proc.stdin.on('error',reject);
    readline.createInterface({input:proc.stdout}).on('line',line=>{
      lines.push(line);
      if(line==='READY|1') proc.stdin.write('SET|1|0,7,122;1,0,65;2,4,105;3,0,50\nPING\nSET|2|\nSET|3|0,0,27\nSET|4|\n');
      if(line==='SET|4|0') proc.stdin.end(eof?'':'QUIT\n');
    });
    proc.on('close',code=>{
      clearTimeout(stop);
      try {
        assert.strictEqual(code,0);
        assert.deepStrictEqual(lines,['READY|1','SET|1|4','SET|2|0','ERROR','SET|4|0']);
        resolve();
      } catch (err) { reject(err); }
    });
  });
}
(async()=>{await check(true);await check(false);console.log('MultiCamKeys.exe OK - IPC, EOF, QUIT');})();
