import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const pkg = JSON.parse(fs.readFileSync('package.json','utf8'));
const file = fs.readdirSync('release').find(name => /^ScanLite-Setup-.*\.exe$/.test(name));
if (!file) throw new Error('Installer missing');
const cli = path.resolve('node_modules/@tauri-apps/cli/tauri.js');
execFileSync(process.execPath,[cli,'signer','sign','--app-version',pkg.version,path.join('release',file)],{stdio:'inherit'});
const signature = fs.readFileSync(path.join('release',file+'.sig'),'utf8').trim();
const repo = process.env.UPDATE_RELEASE_REPOSITORY || process.env.GITHUB_REPOSITORY;
const update = { signature, url:'https://github.com/'+repo+'/releases/download/v'+pkg.version+'/'+file };
fs.writeFileSync('release/latest.json',JSON.stringify({
 version:pkg.version,notes:'ScanLite desktop upgrade to Electron',pub_date:new Date().toISOString(),
 platforms:{'windows-x86_64':update,'windows-x86_64-nsis':update},
},null,2));
