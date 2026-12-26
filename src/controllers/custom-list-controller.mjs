'use strict';

function validate(dependencies){
  if(!dependencies||typeof dependencies!=='object'||Array.isArray(dependencies)){
    throw new TypeError('Custom-list controller dependencies are required');
  }
  const functions=['getData','getTasks','commitChanges','getModalHost','captureModalFocusRestore',
    'showModal','hideModal','el','createId','rerender','showToast','recordDiagnostic'];
  for(const name of functions){
    if(typeof dependencies[name]!=='function') throw new TypeError('Custom-list controller requires '+name);
  }
  if(!dependencies.model||typeof dependencies.model.sanitizeData!=='function'||
      typeof dependencies.model.synchronizeChecklist!=='function'){
    throw new TypeError('Custom-list controller requires the CustomListModel');
  }
  if(!dependencies.todoModel||typeof dependencies.todoModel.synchronizeTaskList!=='function'){
    throw new TypeError('Custom-list controller requires the To-Do model');
  }
  if(!dependencies.view||typeof dependencies.view.renderManager!=='function'){
    throw new TypeError('Custom-list controller requires the manager view');
  }
}
export function createCustomListController(dependencies){
  validate(dependencies);
  const {model,todoModel,view,getData,getTasks,commitChanges,getModalHost,
    captureModalFocusRestore,showModal,hideModal,el,createId,rerender,showToast,recordDiagnostic}=dependencies;
  let disposed=false;
  function openManager(options={}){
    if(disposed) return false;
    const host=getModalHost();
    if(!host||typeof host.appendChild!=='function') throw new TypeError('Custom-list manager host is unavailable');
    captureModalFocusRestore();
    const result=view.renderManager(host,{
      el,model,data:getData(),createId,
      initialListId:typeof options==='string'?options:options.listId,
      createNew:options.createNew===true,
      onCancel:()=>{if(!disposed)hideModal();},
      onSave:save
    });
    showModal();
    return result||true;
  }
  async function save(nextData){
    if(disposed) return false;
    const clean=model.sanitizeData(nextData);
    const currentTasks=getTasks();
    if(!Array.isArray(currentTasks)) throw new TypeError('Custom-list controller requires a task array');
    const nextLists=new Map(clean.lists.map(list=>[list.id,list]));
    const nextTasks=currentTasks.map(task=>{
      if(!task||task.status!=='active'||task.recurrence==='none'||!task.listId) return task;
      const list=nextLists.get(task.listId);
      if(!list) return {...task,listId:null};
      const result=todoModel.synchronizeTaskList(task,list);
      return result.ok?result.task:task;
    });
    try{
      await commitChanges(clean,nextTasks);
    }catch(_error){
      if(disposed) return false;
      recordDiagnostic('storage-write-failed');
      showToast('Could not save reusable lists. Your existing lists and tasks were not changed.');
      return false;
    }
    if(disposed) return true;
    hideModal();
    rerender();
    showToast('Reusable lists saved');
    return true;
  }
  function dispose(){if(disposed)return false;disposed=true;return true;}
  return Object.freeze({
    openManager,save,dispose,
    getSummary(){
      const data=model.sanitizeData(getData());
      const itemCount=data.lists.reduce((sum,list)=>sum+list.items.length,0);
      return {
        listCount:data.lists.length,itemCount,presetCount:data.quantityPresets.length,
        lists:data.lists.map(list=>({id:list.id,name:list.name,itemCount:list.items.length}))
      };
    },
    get isDisposed(){return disposed;}
  });
}
