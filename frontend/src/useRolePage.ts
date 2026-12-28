import {useState,useEffect} from 'react'
export function useRolePage<T extends string>(role:string,allowed:readonly T[],initial:T|(()=>T)) {
  const read=()=>new URL(location.href).searchParams.get(role+'Page') as T
  const [page,change]=useState<T>(()=>allowed.includes(read())?read():typeof initial==='function'?initial():initial)
  useEffect(()=>{
    const restore=()=>change(allowed.includes(read())?read():allowed[0])
    window.addEventListener('popstate',restore)
    return ()=>window.removeEventListener('popstate',restore)
  },[role])
  return [page,(next:T)=>{
    if(next===page)return
    const url=new URL(location.href)
    url.searchParams.set(role+'Page',next)
    history.pushState(null,'',url)
    change(next)
  }] as const
}
