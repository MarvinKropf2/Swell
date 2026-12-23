// A named app gives this endpoint its own Auth session. The document has
// no main-tracker kind and is outside the main tracker's record set.
let ref, db, api, auth, onChange, loaded, stop, generation=0
let current={uid:'',status:'Lokal gespeichert'}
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
      current={uid:user.uid,email:user.email,status:snapshot.metadata.hasPendingWrites?'Lokal gespeichert · Synchronisierung ausstehend':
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
  } catch(e) {
    const messages={'auth/email-already-in-use':'Dieses Konto existiert schon. Melde dich an.',
      'auth/invalid-credential':'E-Mail oder Passwort stimmt nicht.',
      'auth/weak-password':'Wähle ein stärkeres Passwort.',
      'auth/too-many-requests':'Bitte versuche es später erneut.'}
    throw Error(messages[e.code]||'Konto nicht erreichbar. Bitte prüfe deine Verbindung.')
  }
}
