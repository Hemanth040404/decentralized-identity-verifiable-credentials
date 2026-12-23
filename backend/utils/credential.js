/**
 * Convert a date value into an ISO 8601 string.
 */
function dateToIso(value) {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date value.");
  }

  return date.toISOString();
}

/**
 * Build the exact payload that the issuer signs.
 *
 * IMPORTANT:
 * The proof itself is NOT included in this payload.
 * The issuer signs the credential data first and then
 * the resulting signature is stored inside proof.proofValue.
 */
function credentialPayload(credential) {
  if (!credential) {
    throw new Error("Credential is required.");
  }

  const baseTypes = Array.isArray(credential.type)
    ? credential.type
    : ["VerifiableCredential"];

  const types = [...baseTypes];

  if (
    credential.credentialType &&
    !types.includes(credential.credentialType)
  ) {
    types.push(credential.credentialType);
  }

  return {
    "@context":
      credential.context ||
      ["https://www.w3.org/2018/credentials/v1"],

    id: credential.credentialId,

    type: types,

    issuer: credential.issuerDid,

    issuanceDate: dateToIso(credential.issuedAt),

    ...(credential.expiresAt
      ? {
          expirationDate: dateToIso(
            credential.expiresAt
          ),
        }
      : {}),

    credentialSubject: {
      id: credential.holderDid,
      name: credential.subject.name,
      email: credential.subject.email,
      course: credential.subject.course,
      university: credential.subject.university,
      graduationYear:
        credential.subject.graduationYear,
    },
  };
}

/**
 * Build the payload that the holder signs when presenting
 * a credential to a verifier.
 *
 * This is separate from the issuer's credential signature.
 */
function presentationPayload(presentation) {
  if (!presentation) {
    throw new Error("Presentation is required.");
  }

  return {
    type: ["VerifiablePresentation"],

    credentialId: presentation.credentialId,

    holder: presentation.holderDid,

    created: dateToIso(presentation.created),

    disclosedClaims:
      presentation.disclosedClaims || {},
  };
}

/**
 * Determine whether a credential has expired.
 */
function isExpired(credential) {
  if (!credential || !credential.expiresAt) {
    return false;
  }

  const expirationTime = new Date(
    credential.expiresAt
  ).getTime();

  if (Number.isNaN(expirationTime)) {
    return false;
  }

  return expirationTime <= Date.now();
}

module.exports = {
  credentialPayload,
  presentationPayload,
  isExpired,
};