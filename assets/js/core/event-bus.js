import { ConfigurationError } from "./errors.js";
export function createEventBus({validateEvent=()=>true}={}){const listeners=new Map();let closed=false;
 return Object.freeze({
  subscribe(type,handler){if(closed)throw new ConfigurationError("Event bus is closed");if(typeof type!=="string"||!type||typeof handler!=="function")throw new ConfigurationError("Event type and handler are required");const set=listeners.get(type)??new Set();set.add(handler);listeners.set(type,set);let active=true;return()=>{if(!active)return;active=false;set.delete(handler);if(!set.size)listeners.delete(type)}},
  async publish(event){if(closed)throw new ConfigurationError("Event bus is closed");if(!event||typeof event.type!=="string"||!event.type||event.version!==1||typeof event.eventId!=="string"||typeof event.tenantId!=="string"||typeof event.occurredAt!=="string")throw new ConfigurationError("Invalid versioned domain event envelope");if(!validateEvent(event))throw new ConfigurationError("Event rejected by schema validator: "+event.type);const results=[];for(const handler of [...(listeners.get(event.type)??[])])results.push(await handler(Object.freeze({...event})));return results},
  close(){closed=true;listeners.clear()},
  subscriberCount(type){return listeners.get(type)?.size??0}
 });
}
export function createDomainEvent({type,tenantId,actorId,correlationId,eventId,occurredAt=new Date().toISOString(),payload={}}){if(!type||!tenantId||!actorId||!eventId||!correlationId)throw new ConfigurationError("Event type, tenant, actor, event and correlation IDs are required");return Object.freeze({type,version:1,eventId,tenantId,actorId,correlationId,occurredAt,payload:Object.freeze({...payload})})}
