import html from '../private/prototype.html';
import { createBeta } from './core.mjs';
export default { fetch(request,env){return createBeta(html)(request,env);} };
