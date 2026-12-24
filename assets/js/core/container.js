import { ConfigurationError } from "./errors.js";
export function createContainer(){const registrations=new Map(),instances=new Map();let sealed=false;
 return Object.freeze({
  register(token,factory,{lifetime="singleton"}={}){if(sealed)throw new ConfigurationError("Container is sealed");if(typeof token!=="string"||!token.trim()||typeof factory!=="function")throw new ConfigurationError("A token and factory are required");if(!["singleton","transient"].includes(lifetime))throw new ConfigurationError("Unsupported lifetime: "+lifetime);if(registrations.has(token))throw new ConfigurationError("Duplicate dependency: "+token);registrations.set(token,{factory,lifetime});return this},
  value(token,value){return this.register(token,()=>value)},
  resolve(token){const entry=registrations.get(token);if(!entry)throw new ConfigurationError("Dependency not registered: "+token);if(entry.lifetime==="singleton"&&instances.has(token))return instances.get(token);const value=entry.factory(this);if(value===undefined)throw new ConfigurationError("Factory returned undefined: "+token);if(entry.lifetime==="singleton")instances.set(token,value);return value},
  has(token){return registrations.has(token)},
  seal(){sealed=true;return this},
  reset(){instances.clear()}
 });
}
