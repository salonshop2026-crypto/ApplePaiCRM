/** Fetch through PostgREST's row cap instead of treating its first page as full history. */
interface Page<T>{data:T[]|null;error:{message:string}|null;count?:number|null;}
interface RangeQuery<T>{range:(from:number,to:number)=>PromiseLike<Page<T>>;}
export async function readAllRows<T>(query:RangeQuery<T>):Promise<Page<T>>{
  const rows:T[]=[],pageSize=500;let offset=0,expected:number|null=null;const ids=new Set<string>();
  for(let page=0;page<1000;page++){
    const response=await query.range(offset,offset+pageSize-1);
    if(response.error)return {data:null,error:response.error};
    const batch=response.data||[];if(expected!==null&&response.count!=null&&response.count!==expected)return{data:null,error:{message:'Records changed while loading. Retry the report.'}};expected=response.count??expected;
    for(const row of batch){const id=row&&typeof row==='object'?(row as {id?:unknown}).id:undefined;if(id!==undefined){const key=String(id);if(ids.has(key))return{data:null,error:{message:'Record order changed while loading. Retry the report.'}};ids.add(key);}rows.push(row);}offset+=batch.length;
    if(!batch.length){if(expected!==null&&offset<expected)return {data:null,error:{message:'Record loading stopped before the complete history was received. Retry the report.'}};return {data:rows,error:null,count:expected};}
    if(expected!==null?offset>=expected:batch.length<pageSize)return {data:rows,error:null,count:expected};
  }
  return {data:null,error:{message:'History is too large for this view. Use a server-side period report before continuing.'}};
}
