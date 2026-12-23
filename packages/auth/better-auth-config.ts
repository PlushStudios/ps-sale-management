import {betterAuth,type BetterAuthOptions} from 'better-auth';
import {admin,username,twoFactor} from 'better-auth/plugins';
/**
 * Candidate self-managed provider. No server mounts this handler. This factory is
 * validated using synthetic, in-memory tests; production DB adapter, proof of MFA per
 * session, reset delivery, rate-limit storage and company-approved recovery are pending.
 * The Better Auth admin plugin is used SERVER-SIDE ONLY for controlled provisioning;
 * NEVER mount the unrestricted provider handler or map its role into company privileges.
 */
export function createAuthCandidate(config:{baseURL:string;secret:string;database:NonNullable<BetterAuthOptions['database']>;sendReset:NonNullable<NonNullable<BetterAuthOptions['emailAndPassword']>['sendResetPassword']>}){
 const url=new URL(config.baseURL);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||config.secret.length<32)throw new Error('AUTH_CONFIGURATION_INVALID');
 return betterAuth({
  appName:'PS Sale Management',
  baseURL:url.origin,secret:config.secret,database:config.database,
  trustedOrigins:[url.origin],
  emailAndPassword:{
   enabled:true,disableSignUp:true,minPasswordLength:15,maxPasswordLength:128,
   resetPasswordTokenExpiresIn:900,revokeSessionsOnPasswordReset:true,sendResetPassword:config.sendReset
  },
  session:{expiresIn:8*60*60,updateAge:60*60,cookieCache:{enabled:false}},
  advanced:{useSecureCookies:true},
  rateLimit:{enabled:true,window:60,max:30,storage:'database'},
  plugins:[username({minUsernameLength:3,maxUsernameLength:30,immutableUsername:true}),twoFactor({issuer:'PS Sale Management',skipVerificationOnEnable:false}),admin({defaultRole:'user'})]
 });
}
