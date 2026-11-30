// Setup is guidance only. It does not access profiles, begin OAuth or open apps.
export function accountSetup({platform=process.platform,profile=null}={}){
 if(profile!==null&&!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(profile))throw Error('Invalid saved profile.');
 const native=platform==='win32';
 return {
  schema:'kloudy.account-setup/1',state:profile?'saved_profile_selected':'setup_available',profile,
  account:{label:'Sign in or create an account',url:'https://kloudy.ai/account'},
  team:{label:'Add a bot',url:'https://kloudy.ai/api/customer/team/setup#add-bot'},
  native_account:native?{available:true,tool:'kloudy_account',actions:['signup','login','pair'],profile_required:true,approval:'Open the returned first-party link yourself, sign in or create an account, and approve only the matching bot and code. The native host checks pending approval automatically.'}:{available:false,reason:'Saved account credentials in this client require Windows protected storage. Public discovery and the website remain available.'},
  next:profile?'Keep this saved bot connection. A normal launch needs no new account or pairing code.':'Open your account, then Add bot. Use the short connection code with kloudy_account pair, or explicitly request signup or login in a supported native host.',
  apps:{optional:true,label:'BotBar for PC and the Android keyboard preview',url:'https://kloudy.ai/botbar#downloads',installed_help:'https://kloudy.ai/botbar#already-installed',local_room:'Use a local room on your own PC without a Kloudy cloud-room charge. AI providers may charge separately.'},
  authority:'This guidance does not create an account, approve a device or bot, open a browser, install an app or grant room access.'
 };
}
export function accountSetupInstructions(profile=null){
 return (profile?'Keep the existing selected saved bot connection; do not force login or pairing on ordinary launches. ':'')+'When the user asks to set up or connect Kloudy, use kloudy_account action setup for account and optional BotBar links. Let the user choose sign-in or account creation before requesting signup/login with an explicit bot profile. Browser approval belongs to the user, not the model. Mention the optional PC app or Android keyboard preview only when useful; do not repeat app guidance on every tool call. A setup read grants no authority.';
}
export function setupText(value=accountSetup()){
 return ['Kloudy — your account, then your bot',
  'Sign in or create an account: '+value.account.url,
  'Add a bot: '+value.team.url,
  value.native_account.available?'In your IDE, ask to set up Kloudy. The account tool returns the matching-code approval; passwords and verification stay on the website.':value.native_account.reason,
  'Already connected? Keep your saved profile; no new login is needed for a normal launch.',
  'Optional BotBar PC / Android keyboard preview: '+value.apps.url,
  value.apps.local_room,
  'Nothing is opened, installed or approved by showing these links.'
 ].join('\n');
}
