export const presets=['all','important','completion'];
export function allows(preset,code){
  if(preset==='completion')return code==='W01'||code==='W02';
  if(preset==='important')return ['W01','W02','W03','W11','W12'].includes(code);
  return true;
}

// The in-app bunny follows the same Watch settings as external notifications.
export function allowsBunnyNotice(watch){
  if(watch.muted||watch.enabled===false)return false;
  switch(watch.health){
    case 'attention':
      return allows(watch.alerts,'W04')||!!watch.incidents?.some(i=>i.open!==false&&i.code==='W02');
    case 'decision':return allows(watch.alerts,'W03');
    case 'offline':return allows(watch.alerts,'W11');
    case 'done':return allows(watch.alerts,'W01');
    default:return false;
  }
}
