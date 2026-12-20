// Shared nursing staff document labels and private-file access.
const DOCUMENT_LABELS = {
  identity_document: "Identity Proof",
  passport_photo: "Passport Size Photo",
  class_10_certificate: "Class 10 Marksheet / Certificate",
  class_12_certificate: "Class 12 Marksheet / Certificate",
  qualification_certificate: "Nursing Qualification Certificate",
  nursing_marksheet: "Nursing Marksheet / Transcript",
  nursing_registration: "Nursing Registration Certificate",
  experience_certificate: "Experience Certificate",
  relieving_letter: "Relieving Letter",
  course_certificate: "Additional Course Certificate",
  other: "Other Document"
};

export function getStaffDocumentLabel(type) {
  return DOCUMENT_LABELS[type] || String(type || "Document").replaceAll("_", " ");
}

export async function createStaffDocumentSignedUrl(
  supabase,
  doc,
  { download = false, expiresIn = 300 } = {}
) {
  if (!doc?.file_path) throw new Error("Document file path is missing.");
  const options = download ? { download: doc.file_name || true } : {};
  const { data, error } = await supabase.storage
    .from("staff-documents")
    .createSignedUrl(doc.file_path, expiresIn, options);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error("Document link could not be created.");
  return data.signedUrl;
}
