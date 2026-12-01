import tables from './plinkoTables.json'
export const plinkoTables=tables
export const plinkoPayouts = {
  low: [3,2,1.2,.8,.5,.8,1.2,2,3],
  medium: [16,4,1.5,.5,.25,.5,1.5,4,16],
  high: [40,5,1,.2,0,.2,1,5,40],
}
export type Risk = keyof typeof plinkoPayouts
export function boardPath(path:number[],rows:number) {
  const step=100/(rows+1)
  const points=[{x:650,y:35},{x:650,y:80}]
  let x=50
  path.forEach((d,i)=>{x+=(d?1:-1)*step/2;points.push({x:x*13,y:80+(i+1)*520/rows})})
  points.push({x:x*13,y:640})
  return points
}
export function plinkoPath(path: number[]) {
  const points = [{x:320,y:26},{x:320,y:58}]
  path.forEach((direction,i)=>points.push({x:points.at(-1)!.x+(direction?28:-28),y:96+i*38}))
  points.push({x:points.at(-1)!.x,y:402})
  return points
}
