export class DomainError extends Error{constructor(code,message,details={}){super(message);this.name="DomainError";this.code=code;this.details=Object.freeze({...details})}}
export class ConfigurationError extends Error{constructor(message,details={}){super(message);this.name="ConfigurationError";this.details=Object.freeze({...details})}}
export class AuthorizationError extends Error{constructor(permission){super("Permission denied: "+permission);this.name="AuthorizationError";this.permission=permission}}
