export function requestGoogleAccessToken(scope:string):Promise<string>{
  return new Promise((resolve,reject)=>{
    const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID;if(!clientId){reject(new Error('Add VITE_GOOGLE_CLIENT_ID to the workspace-root .env.local and enable the requested read-only API.'));return}
    const request=()=>{const google=window.google?.accounts?.oauth2;if(!google){reject(new Error('Google Sign-In could not load. Check your network and try again.'));return}const client=google.initTokenClient({client_id:clientId,scope,callback:(response)=>response.access_token?resolve(response.access_token):reject(new Error(response.error||'Google access was not granted.')),error_callback:(error)=>reject(new Error(error.type||'Google sign-in failed.'))});client.requestAccessToken()};
    if(window.google?.accounts?.oauth2){request();return}const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=request;script.onerror=()=>reject(new Error('Could not load Google Sign-In.'));document.head.append(script);
  });
}
