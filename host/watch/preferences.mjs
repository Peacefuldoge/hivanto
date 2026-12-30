export const presets=['all','important','completion'];
export function allows(preset,code){
  if(preset==='completion')return code==='W01'||code==='W02';
  if(preset==='important')return ['W01','W02','W03','W11','W12'].includes(code);
  return true;
}
