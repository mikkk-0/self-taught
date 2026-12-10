module.exports = async function ({github, context}) {
const fs = require('fs');
const input = JSON.parse(process.env.SUBMISSION);
if (!/^[a-f0-9-]{36}$/.test(input.id)) throw new Error('Invalid request ID');
const result = fs.existsSync('/tmp/tech-result.json') ? JSON.parse(fs.readFileSync('/tmp/tech-result.json','utf8')) : {passed:false,status:'error',log:'Runner failed before checking. Open the Actions log.'};
result.workflow = `https://github.com/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`;
const branch = input.qa ? 'tech-qa-progress' : 'tech-progress';
try { await github.rest.git.getRef({...context.repo, ref:`heads/${branch}`}); }
catch (e) {
  if (e.status !== 404) throw e;
  const {data: ref} = await github.rest.git.getRef({...context.repo,ref:`heads/${context.payload.repository.default_branch}`});
  try { await github.rest.git.createRef({...context.repo,ref:`refs/heads/${branch}`,sha:ref.object.sha}); }
  catch (createError) { if (createError.status !== 422) throw createError; }
}
if (result.passed && input.action === 'review') throw new Error('AI feedback cannot award automatic credit');
if (result.passed) {
  if (!['qa','rd','go'].includes(input.course) || !/^(\d{2}|project-[a-z]+)$/.test(input.lesson)) throw new Error('Invalid course');
  const lesson = JSON.parse(fs.readFileSync(`tech/data/${input.course}/${input.lesson}.json`,'utf8'));
  const task = lesson.tasks.find(t => t.id === input.task);
  if (!task || task.kind === 'manual') throw new Error('Invalid task');
  const allowed = new Set(lesson.files.filter(f => f.editable).map(f => f.path));
  const files = Object.fromEntries(task.files.filter(p => allowed.has(p) && typeof input.files[p] === 'string').map(p => [p,input.files[p]]));
  result.acceptedAt = new Date().toISOString();
  for (let attempt=0;attempt<4;attempt++) {
    let current = null;
    try { current = (await github.rest.repos.getContent({...context.repo,ref:branch,path:'tech-solutions/progress.json'})).data; }
    catch (e) { if (e.status !== 404) throw e; }
    const state = current ? JSON.parse(Buffer.from(current.content,'base64').toString('utf8')) : {version:1,drafts:{},completed:{}};
    state.completed[`${input.course}/${input.task}`] = {files,kind:task.kind,time:result.acceptedAt};
    try {
      const saved = await github.rest.repos.createOrUpdateFileContents({...context.repo,branch,path:'tech-solutions/progress.json',message:`Accept ${input.course}/${input.task}`,content:Buffer.from(JSON.stringify(state,null,2)).toString('base64'),...(current ? {sha:current.sha} : {})});
      result.commit = saved.data.commit.html_url;
      break;
    } catch (e) { if (![409,422].includes(e.status) || attempt === 3) throw e; }
  }
}
await github.rest.repos.createOrUpdateFileContents({...context.repo,branch,path:`tech-runs/${input.id}.json`,message:`Tech result ${input.id}`,content:Buffer.from(JSON.stringify(result)).toString('base64')});
};
