import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [root]=process.argv.slice(2);
// Copy only non-sensitive build options from the known JSONC production config.
// Remove comments using line-only comments: source currently has exactly one.
const config=JSON.parse(readFileSync(root+'/wrangler.jsonc','utf8').replace(/^\s*\/\/[^\n]*$/gm,''));
assert(['src/worker.js','src/entry.js'].includes(config.main));
const offline={name:'tgbot-smoke-local-dry-run',main:config.main,compatibility_date:config.compatibility_date,compatibility_flags:config.compatibility_flags,workers_dev:false,preview_urls:false,observability:{enabled:false},vars:{WORKER_ORIGIN:'https://example.invalid'},triggers:config.triggers,d1_databases:[{binding:'DB',database_name:'synthetic-local-only',database_id:'00000000-0000-4000-8000-000000000001',migrations_dir:'migrations'}]};
if(config.assets){offline.assets=config.assets;offline.vars.TIMEZONE_MINI_APP='1';}
if(config.vars?.SUPPORT_URL)offline.vars.SUPPORT_URL=config.vars.SUPPORT_URL;
writeFileSync(root+'/wrangler.prepublication.local.json',JSON.stringify(offline,null,2)+'\n');
