import React from 'react';
/** Keeps a failed route/chunk from blanking the app; reload is an explicit user action. */
export class RouteErrorBoundary extends React.Component<{children:React.ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error:Error){console.error('Page failed to load:',error);}
  render(){if(this.state.failed)return <main className="min-h-screen flex items-center justify-center p-6"><div role="alert" className="max-w-md space-y-4"><h1 className="text-xl font-semibold">This page could not load</h1><p>Check your connection, then reload the app. If you were saving a payment or stock change, check its saved record before starting another action.</p><button className="rounded bg-primary text-primary-foreground px-4 py-2" onClick={()=>window.location.reload()}>Reload app</button></div></main>;return this.props.children;}
}
