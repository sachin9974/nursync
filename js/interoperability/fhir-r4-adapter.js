/**
 * Pure FHIR R4 (4.0.1) resource mappers. These do not transmit or persist PHI.
 * Integration profiles, identifiers and terminology must be hospital-approved.
 */
export const FHIR_R4_VERSION="4.0.1";
function requireValue(value,label){if(typeof value!=="string"||!value.trim())throw new TypeError(label+" is required.");return value.trim();}
function identifier(system,value){return {system:requireValue(system,"Identifier system"),value:requireValue(value,"Identifier value")};}
export function toFhirOrganization({id,identifierSystem,name}){return {resourceType:"Organization",id:requireValue(id,"Organization id"),identifier:[identifier(identifierSystem,id)],active:true,name:requireValue(name,"Organization name")};}
export function toFhirLocation({id,identifierSystem,name,organizationId,status="active",physicalTypeCode="wa"}){return {resourceType:"Location",id:requireValue(id,"Location id"),identifier:[identifier(identifierSystem,id)],status,name:requireValue(name,"Location name"),managingOrganization:organizationId?{reference:"Organization/"+requireValue(organizationId,"Organization id")}:undefined,physicalType:{coding:[{system:"http://terminology.hl7.org/CodeSystem/location-physical-type",code:physicalTypeCode}]}};}
export function toFhirPractitioner({id,identifierSystem,name,active=true}){return {resourceType:"Practitioner",id:requireValue(id,"Practitioner id"),identifier:[identifier(identifierSystem,id)],active,name:[{text:requireValue(name,"Practitioner name")}]};}
export function toFhirPractitionerRole({id,identifierSystem,practitionerId,organizationId,roleCode,roleDisplay,active=true}){return {resourceType:"PractitionerRole",id:requireValue(id,"PractitionerRole id"),identifier:[identifier(identifierSystem,id)],active,practitioner:{reference:"Practitioner/"+requireValue(practitionerId,"Practitioner id")},organization:{reference:"Organization/"+requireValue(organizationId,"Organization id")},code:[{coding:[{system:requireValue(identifierSystem,"Role code system"),code:requireValue(roleCode,"Role code"),display:requireValue(roleDisplay,"Role display")}]}]};}
export function toFhirPatientReference({patientId,identifierSystem}){return {reference:"Patient/"+requireValue(patientId,"Patient id"),identifier:identifier(identifierSystem,patientId)};}
