import { ConfigurationError } from "./errors.js";
export function createPluginHost({context,allowedCapabilities=[]}={}){const plugins=new Map();let locked=false;
 return Object.freeze({
  register(plugin){if(locked)throw new ConfigurationError("Plugin host is locked");if(!plugin||typeof plugin.id!=="string"||!plugin.id||typeof plugin.activate!=="function")throw new ConfigurationError("Plugin id and activate() are required");if(plugins.has(plugin.id))throw new ConfigurationError("Duplicate plugin: "+plugin.id);const capabilities=[...(plugin.capabilities??[])];for(const capability of capabilities)if(!allowedCapabilities.includes(capability))throw new ConfigurationError("Plugin capability not approved: "+capability);plugins.set(plugin.id,{...plugin,capabilities,state:"registered",dispose:null});return this},
  async activate(id){const plugin=plugins.get(id);if(!plugin)throw new ConfigurationError("Unknown plugin: "+id);if(plugin.state==="active")return this.get(id);const dependencies=plugin.dependencies??[];for(const dependency of dependencies)if(plugins.get(dependency)?.state!=="active")throw new ConfigurationError("Plugin dependency is not active: "+dependency);const dispose=await plugin.activate({context,capabilities:Object.freeze([...plugin.capabilities])});if(dispose!==undefined&&typeof dispose!=="function")throw new ConfigurationError("Plugin disposer must be a function");plugin.dispose=dispose??null;plugin.state="active";return this.get(id)},
  async deactivate(id){const plugin=plugins.get(id);if(!plugin)throw new ConfigurationError("Unknown plugin: "+id);if(plugin.state!=="active")return this.get(id);const dependent=[...plugins.values()].find(item=>item.state==="active"&&(item.dependencies??[]).includes(id));if(dependent)throw new ConfigurationError("Deactivate dependent plugin first: "+dependent.id);await plugin.dispose?.();plugin.dispose=null;plugin.state="stopped";return this.get(id)},
  get(id){const p=plugins.get(id);return p?Object.freeze({id:p.id,state:p.state,capabilities:Object.freeze([...p.capabilities])}):null},
  list(){return [...plugins.keys()].map(id=>this.get(id))},
  lock(){locked=true;return this}
 });
}
