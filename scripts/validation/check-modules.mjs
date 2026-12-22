import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
for(const directory of ['packages','apps']){
  for(const entry of await readdir(directory,{recursive:true,withFileTypes:true})){
    if(entry.isFile()&&entry.name.endsWith('.ts'))await import(pathToFileURL(resolve(entry.parentPath,entry.name)));
  }
}
console.log('All runtime modules loaded successfully (not TypeScript static typecheck)');
