// A named app gives this endpoint its own Auth session. The document has
// no main-tracker kind and is outside the main tracker's record set.
let ref, db, api, auth, onChange, loaded, stop, generation=0
let current={uid:'',status:'Lokal gespeichert'}
const profile=user=>({uid:user.uid,email:user.email,name:user.displayName,verified:user.emailVerified,providers:user.providerData.map(p=>p.providerId)})
const refreshProfile=()=>{if(auth.currentUser&&current.uid===auth.currentUser.uid){current={...current,...profile(auth.currentUser)};onChange(current)}}
const status = message => {
  current={...current,status:message}
  onChange(current)
}

export function saveCloud(state) {
  if(!ref) return
  const target=ref
  const {busy,...record}=state
  status('Wird synchronisiert …')
  api.setDoc(target,{data:record}).catch(()=>{
    if(ref===target) status('Speichern fehlgeschlagen · lokal gesichert')
  })
}

async function start() {
  const base='https://www.gstatic.com/firebasejs/11.10.0/'
  const [app,a,f]=await Promise.all(['app','auth','firestore'].map(name=>import(base+'firebase-'+name+'.js')))
  const instance=app.initializeApp(window.SWELL_FIREBASE_CONFIG,'swell-flex')
  api=f
  try {db=f.initializeFirestore(instance,{localCache:f.persistentLocalCache({tabManager:f.persistentMultipleTabManager()})})}
  catch {db=f.getFirestore(instance)}
  auth=a.getAuth(instance)
  auth.languageCode='de'
  a.onAuthStateChanged(auth,user=>{
    const id=++generation
    stop?.()
    ref=null
    if(!user){
      current={uid:'',status:'Lokal gespeichert'}
      onChange(current)
      return
    }
    const target=f.doc(db,'users',user.uid,'swellData','flex_v1')
    stop=f.onSnapshot(target,{includeMetadataChanges:true},snapshot=>{
      if(id!==generation) return
      if(!snapshot.exists() && snapshot.metadata.fromCache) {
        status('Zum ersten Laden ist eine Verbindung nötig.')
        return
      }
      ref=target
      current={...profile(user),status:snapshot.metadata.hasPendingWrites?'Lokal gespeichert · Synchronisierung ausstehend':
        snapshot.metadata.fromCache?'Lokal gespeichert · offline':'Mit Konto verbunden'}
      onChange(current,snapshot.exists()?snapshot.data().data:null)
    },()=>{
      if(id!==generation) return
      ref=null
      status('Kein Zugriff auf die Cloud · lokal gespeichert')
    })
  })
  return a
}

export function connect(listener) {
  onChange=listener
  loaded=start().catch(()=>{status('Cloud nicht erreichbar · lokal gespeichert');return null})
}

export async function accountAction(action,email,password) {
  const a=await loaded
  if(!a) throw Error('Prüfe deine Verbindung und lade die App erneut.')
  try {
    if(action==='google') await a.signInWithPopup(auth,new a.GoogleAuthProvider())
    if(action==='login') await a.signInWithEmailAndPassword(auth,email,password)
    if(action==='register') await a.createUserWithEmailAndPassword(auth,email,password)
    if(action==='logout') await a.signOut(auth)
    if(action==='resetPassword') await a.sendPasswordResetEmail(auth,email)
    if(['verify','refresh','accountReset','link'].includes(action)){
      const user=auth.currentUser
      if(!user||!user.email)throw Error('Bitte melde dich erneut an.')
      if(action==='verify'&&!user.emailVerified)await a.sendEmailVerification(user)
      if(action==='refresh'){await a.reload(user);await user.getIdToken(true)}
      if(action==='accountReset')await a.sendPasswordResetEmail(auth,user.email)
      if(action==='link'){
        if(!user.emailVerified||!user.providerData.some(p=>p.providerId==='google.com')||user.providerData.some(p=>p.providerId==='password'))throw Error('Diese Anmeldemethode kann nicht verknüpft werden.')
        if(typeof password!=='string'||password.length<12)throw Error('Verwende mindestens 12 Zeichen.')
        await a.reauthenticateWithPopup(user,new a.GoogleAuthProvider())
        await a.linkWithCredential(user,a.EmailAuthProvider.credential(user.email,password))
        await a.reload(user)
      }
      refreshProfile()
    }
  } catch(e) {
    const messages={'auth/email-already-in-use':'Dieses Konto existiert schon. Melde dich an.',
      'auth/invalid-credential':'E-Mail oder Passwort stimmt nicht.',
      'auth/weak-password':'Wähle ein stärkeres Passwort.',
      'auth/requires-recent-login':'Bitte melde dich erneut an.',
      'auth/provider-already-linked':'Diese Anmeldemethode ist bereits verbunden.',
      'auth/credential-already-in-use':'Diese Anmeldemethode ist bereits mit einem anderen Konto verbunden.',
      'auth/too-many-requests':'Bitte versuche es später erneut.'}
    throw Error(messages[e.code]||(e.code?'Konto nicht erreichbar. Bitte prüfe deine Verbindung.':e.message||'Konto nicht erreichbar.'))
  }
}
