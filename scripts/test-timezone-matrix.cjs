'use strict';

const {spawnSync}=require('node:child_process');

const zones=[
  'Asia/Kolkata',
  'America/Los_Angeles',
  'Pacific/Auckland'
];
const modelTests=[
  'tests/date-key.cjs',
  'tests/today-model.cjs',
  'tests/calendar-history-model.cjs',
  'tests/stats-model.cjs',
  'tests/settings-model.cjs',
  'tests/habit-form-model.cjs'
];

for(const timezone of zones){
  process.stdout.write('\n=== Model test matrix: ' + timezone + ' ===\n');
  const result=spawnSync(process.execPath,['--test',...modelTests],{
    cwd:process.cwd(),
    env:{...process.env,TZ:timezone},
    stdio:'inherit'
  });
  if(result.error) throw result.error;
  if(result.status!==0){
    process.stderr.write('Timezone model tests failed for ' + timezone + '\n');
    process.exit(result.status || 1);
  }
}
