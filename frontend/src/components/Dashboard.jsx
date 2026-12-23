import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  apiRequest,
  clearSession,
  getSession,
  formatDate,
} from "../lib/api";

export default function Dashboard() {
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [did, setDid] = useState(null);

  const [loading, setLoading] = useState(true);
  const [creatingDid, setCreatingDid] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const currentSession = getSession();

    if (!currentSession?.user || !currentSession?.token) {
      navigate("/login", { replace: true });
      return;
    }

    setSession(currentSession);
    loadDashboard();
  }, [navigate]);

  async function loadDashboard() {
    try {
      setLoading(true);
      setError("");

      const didResult = await apiRequest("/did/me").catch(
        () => null
      );

      setDid(
        didResult?.data?.did ||
          didResult?.did ||
          null
      );
    } finally {
      setLoading(false);
    }
  }

  async function createDID() {
    try {
      setCreatingDid(true);
      setMessage("");
      setError("");

      const result = await apiRequest("/did/create", {
        method: "POST",
      });

      setDid(
        result.data?.did ||
          result.did ||
          null
      );

      setMessage(
        result.message ||
          "DID created successfully."
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreatingDid(false);
    }
  }

  function logout() {
    clearSession();
    navigate("/login", {
      replace: true,
    });
  }

  if (loading) {
    return (
      <main className="dashboard">
        <section className="dashboard-card">
          <h2>
            Loading your identity workspace...
          </h2>

          <p className="muted">
            Connecting to the DID/VC backend.
          </p>
        </section>
      </main>
    );
  }

  if (!session?.user) {
    return (
      <main className="dashboard">
        <section className="dashboard-card">
          <h2>Session expired</h2>

          <button
            className="primary-button"
            onClick={() =>
              navigate("/login", {
                replace: true,
              })
            }
          >
            Go to Login
          </button>
        </section>
      </main>
    );
  }

  const user = session.user;

  return (
    <main className="dashboard">

      {/* HEADER */}

      <header className="dashboard-header">

        <div>
          <p className="eyebrow">
            DECENTRALIZED IDENTITY
          </p>

          <h1>
            Identity Workspace
          </h1>

          <p className="muted">
            Manage your DID and Verifiable
            Credentials.
          </p>
        </div>

        <button
          onClick={logout}
          className="secondary-button"
        >
          Logout
        </button>

      </header>


      {/* GLOBAL MESSAGES */}

      {message && (
        <div className="alert success">
          {message}
        </div>
      )}

      {error && (
        <div className="alert error">
          {error}
        </div>
      )}


      {/* ACCOUNT */}

      <section className="dashboard-card">

        <p className="eyebrow">
          ACCOUNT
        </p>

        <h2>
          Welcome, {user.name} 👋
        </h2>

        <div className="profile-grid">

          <div>
            <span className="muted">
              Email
            </span>

            <strong>
              {user.email}
            </strong>
          </div>

          <div>
            <span className="muted">
              Role
            </span>

            <strong>
              {user.role}
            </strong>
          </div>

        </div>

      </section>


      {/* HOLDER */}

      {user.role === "holder" && (
        <HolderDashboard
          did={did}
          creatingDid={creatingDid}
          createDID={createDID}
        />
      )}


      {/* ISSUER */}

      {user.role === "issuer" && (
        <IssuerDashboard
          did={did}
          creatingDid={creatingDid}
          createDID={createDID}
        />
      )}


      {/* VERIFIER */}

      {user.role === "verifier" && (
        <VerifierDashboard
          did={did}
          creatingDid={creatingDid}
          createDID={createDID}
        />
      )}

    </main>
  );
}


/* =========================================================
   HOLDER DASHBOARD
   ========================================================= */

function HolderDashboard({
  did,
  creatingDid,
  createDID,
}) {
  const [credentials, setCredentials] =
    useState([]);

  const [loadingCredentials, setLoadingCredentials] =
    useState(true);

  const [credentialError, setCredentialError] =
    useState("");

  const [verificationRequests, setVerificationRequests] =
    useState([]);

  const [loadingRequests, setLoadingRequests] =
    useState(true);

  const [requestActionLoading, setRequestActionLoading] =
    useState("");

  const [selectedCredentials, setSelectedCredentials] =
    useState({});

  const [requestMessage, setRequestMessage] =
    useState("");

  const [requestError, setRequestError] =
    useState("");


  useEffect(() => {
    loadHolderCredentials();
    loadVerificationRequests();
  }, []);


  async function loadHolderCredentials() {
    try {
      setLoadingCredentials(true);
      setCredentialError("");

      const result = await apiRequest(
        "/credentials/holder/me"
      );

      setCredentials(
        result.data?.credentials ||
          result.credentials ||
          []
      );

    } catch (requestError) {

      setCredentialError(
        requestError.message
      );

    } finally {

      setLoadingCredentials(false);

    }
  }


  async function loadVerificationRequests() {
    try {
      setLoadingRequests(true);
      setRequestError("");

      const result = await apiRequest(
        "/verification/requests/holder/me"
      );

      setVerificationRequests(
        result.data?.requests ||
          result.requests ||
          []
      );

    } catch (requestError) {

      setRequestError(
        requestError.message
      );

    } finally {

      setLoadingRequests(false);

    }
  }


  function handleCredentialSelection(
    requestId,
    credentialId
  ) {
    setSelectedCredentials((current) => ({
      ...current,
      [requestId]: credentialId,
    }));
  }


  async function approveRequest(requestId) {
    const credentialId =
      selectedCredentials[requestId];

    if (!credentialId) {
      setRequestError(
        "Select a credential before approving the request."
      );
      return;
    }

    try {

      setRequestActionLoading(requestId);
      setRequestMessage("");
      setRequestError("");

      const result = await apiRequest(
        `/verification/request/${encodeURIComponent(
          requestId
        )}/approve`,
        {
          method: "POST",

          body: JSON.stringify({
            credentialId,
          }),
        }
      );

      setRequestMessage(
        result.message ||
          "Selected credential was presented successfully."
      );

      await loadVerificationRequests();

    } catch (requestError) {

      setRequestError(
        requestError.message
      );

    } finally {

      setRequestActionLoading("");

    }
  }


  async function rejectRequest(requestId) {
    const confirmed = window.confirm(
      "Are you sure you want to reject this verification request?"
    );

    if (!confirmed) {
      return;
    }

    try {

      setRequestActionLoading(requestId);
      setRequestMessage("");
      setRequestError("");

      const result = await apiRequest(
        `/verification/request/${encodeURIComponent(
          requestId
        )}/reject`,
        {
          method: "POST",
        }
      );

      setRequestMessage(
        result.message ||
          "Verification request rejected."
      );

      await loadVerificationRequests();

    } catch (requestError) {

      setRequestError(
        requestError.message
      );

    } finally {

      setRequestActionLoading("");

    }
  }


  const activeCredentials =
    credentials.filter(
      (credential) =>
        credential.status === "active"
    );


  return (
    <>

      {/* HOLDER DID */}

      <section className="dashboard-card">

        <p className="eyebrow">
          HOLDER WALLET
        </p>

        <h2>
          🪪 Decentralized Identity
        </h2>

        <p className="muted">
          Manage your decentralized identity
          and Verifiable Credentials.
        </p>

        {!did ? (

          <div className="empty-state">

            <h3>
              No DID yet
            </h3>

            <p>
              Create your decentralized
              identifier to receive
              Verifiable Credentials.
            </p>

            <button
              className="primary-button"
              onClick={createDID}
              disabled={creatingDid}
            >
              {creatingDid
                ? "Creating DID..."
                : "🪪 Create DID"}
            </button>

          </div>

        ) : (

          <DidCard did={did} />

        )}

      </section>


      {/* CREDENTIAL WALLET */}

      <section className="dashboard-card">

        <p className="eyebrow">
          CREDENTIAL WALLET
        </p>

        <h2>
          🎓 My Credentials
        </h2>

        <p className="muted">
          Verifiable Credentials issued to you
          are stored in your digital wallet.
        </p>

        {credentialError && (
          <div className="alert error">
            {credentialError}
          </div>
        )}

        {loadingCredentials ? (

          <div className="empty-state">

            <h3>
              Loading credentials...
            </h3>

            <p className="muted">
              Checking your credential wallet.
            </p>

          </div>

        ) : credentials.length === 0 ? (

          <div className="empty-state">

            <h3>
              No credentials yet
            </h3>

            <p>
              When a university or other issuer
              issues a credential to your account,
              it will appear here.
            </p>

          </div>

        ) : (

          <div className="credential-list">

            {credentials.map(
              (credential) => (

                <article
                  className="credential-card"
                  key={
                    credential.credentialId
                  }
                >

                  <div className="credential-card-header">

                    <div>

                      <h3>
                        {credential.credentialType ||
                          "Verifiable Credential"}
                      </h3>

                      <p className="muted">
                        Issued by{" "}
                        {credential.subject
                          ?.university ||
                          "University"}
                      </p>

                    </div>

                    <StatusBadge
                      status={
                        credential.status
                      }
                    />

                  </div>


                  <div className="credential-details">

                    <div>
                      <span>
                        Name
                      </span>

                      <strong>
                        {credential.subject
                          ?.name}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Email
                      </span>

                      <strong>
                        {credential.subject
                          ?.email}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Course
                      </span>

                      <strong>
                        {credential.subject
                          ?.course}
                      </strong>
                    </div>

                    <div>
                      <span>
                        University
                      </span>

                      <strong>
                        {credential.subject
                          ?.university}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Graduation Year
                      </span>

                      <strong>
                        {credential.subject
                          ?.graduationYear}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Issued
                      </span>

                      <strong>
                        {formatDate(
                          credential.issuedAt
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Expires
                      </span>

                      <strong>
                        {formatDate(
                          credential.expiresAt
                        )}
                      </strong>
                    </div>

                  </div>


                  <div className="credential-id">

                    <span className="muted">
                      Credential ID
                    </span>

                    <code>
                      {credential.credentialId}
                    </code>

                  </div>

                </article>

              )
            )}

          </div>

        )}

      </section>


      {/* VERIFICATION REQUESTS */}

      <section className="dashboard-card">

        <p className="eyebrow">
          VERIFICATION REQUESTS
        </p>

        <h2>
          🔔 Requests From Verifiers
        </h2>

        <p className="muted">
          Organizations can request specific
          claims from your credentials. You
          decide which credential to present.
        </p>

        {requestMessage && (
          <div className="alert success">
            {requestMessage}
          </div>
        )}

        {requestError && (
          <div className="alert error">
            {requestError}
          </div>
        )}

        {loadingRequests ? (

          <div className="empty-state">

            <h3>
              Loading verification requests...
            </h3>

          </div>

        ) : verificationRequests.length === 0 ? (

          <div className="empty-state">

            <h3>
              No verification requests
            </h3>

            <p>
              Requests from organizations
              will appear here.
            </p>

          </div>

        ) : (

          <div className="verification-request-list">

            {verificationRequests.map(
              (request) => {

                const isPending =
                  request.status === "pending";

                const claims =
                  Array.isArray(
                    request.requestedClaims
                  )
                    ? request.requestedClaims
                    : [];

                const selectedCredentialId =
                  selectedCredentials[
                    request.requestId
                  ];

                return (
                  <article
                    className="verification-request-card"
                    key={
                      request.requestId ||
                      request._id
                    }
                  >

                    <div className="verification-request-header">

                      <div>

                        <h3>
                          🔍 Credential Verification
                        </h3>

                        <p className="muted">
                          {request.purpose ||
                            "Credential verification"}
                        </p>

                        {request.verifier && (
                          <p className="muted">
                            Requested by{" "}
                            <strong>
                              {request.verifier.name}
                            </strong>
                            {" "}
                            (
                            {request.verifier.email}
                            )
                          </p>
                        )}

                      </div>

                      <RequestStatusBadge
                        status={
                          request.status
                        }
                      />

                    </div>


                    <div className="requested-claims">

                      <span className="muted">
                        Information requested:
                      </span>

                      <div className="claim-chip-list">

                        {claims.map(
                          (claim) => (

                            <span
                              className="claim-chip"
                              key={claim}
                            >
                              {formatClaimName(
                                claim
                              )}
                            </span>

                          )
                        )}

                      </div>

                    </div>


                    <div className="credential-details">

                      <div>
                        <span>
                          Request ID
                        </span>

                        <strong>
                          {request.requestId}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Requested Claims
                        </span>

                        <strong>
                          {claims.length}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Created
                        </span>

                        <strong>
                          {formatDate(
                            request.createdAt ||
                              request.created
                          )}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Expires
                        </span>

                        <strong>
                          {formatDate(
                            request.expiresAt
                          )}
                        </strong>
                      </div>

                    </div>


                    {isPending && (

                      <div className="credential-selection">

                        <label>

                          <strong>
                            Select credential to present
                          </strong>

                          <span className="muted">
                            Choose which credential
                            you want to present to
                            this verifier.
                          </span>

                          <select
                            value={
                              selectedCredentialId ||
                              ""
                            }
                            onChange={(event) =>
                              handleCredentialSelection(
                                request.requestId,
                                event.target.value
                              )
                            }
                          >

                            <option value="">
                              Select a credential...
                            </option>

                            {activeCredentials.map(
                              (credential) => (

                                <option
                                  key={
                                    credential.credentialId
                                  }
                                  value={
                                    credential.credentialId
                                  }
                                >
                                  {credential.credentialType ||
                                    "Verifiable Credential"}
                                  {" — "}
                                  {credential.subject
                                    ?.course ||
                                    "Credential"}
                                  {" — "}
                                  {credential.subject
                                    ?.university ||
                                    "University"}
                                </option>

                              )
                            )}

                          </select>

                        </label>


                        {activeCredentials.length ===
                          0 && (

                          <p className="muted">
                            You do not currently have
                            an active credential that
                            can be presented.
                          </p>

                        )}


                        <div className="credential-actions">

                          <button
                            className="secondary-button"
                            disabled={
                              requestActionLoading ===
                              request.requestId
                            }
                            onClick={() =>
                              rejectRequest(
                                request.requestId
                              )
                            }
                          >
                            Reject
                          </button>

                          <button
                            className="primary-button"
                            disabled={
                              requestActionLoading ===
                                request.requestId ||
                              !selectedCredentialId
                            }
                            onClick={() =>
                              approveRequest(
                                request.requestId
                              )
                            }
                          >
                            {requestActionLoading ===
                            request.requestId
                              ? "Creating Presentation..."
                              : "✓ Approve & Present"}
                          </button>

                        </div>

                      </div>

                    )}


                    {request.status ===
                      "approved" && (

                      <div className="alert success">
                        ✓ You approved this request
                        and presented your selected
                        credential.
                      </div>

                    )}


                    {request.status ===
                      "verified" && (

                      <div className="alert success">
                        ✅ Your credential presentation
                        has been successfully verified.
                      </div>

                    )}


                    {request.status ===
                      "failed" && (

                      <VerificationFailure
                        request={request}
                      />

                    )}

                  </article>
                );
              }
            )}

          </div>

        )}

      </section>

    </>
  );
}


/* =========================================================
   ISSUER DASHBOARD
   ========================================================= */

function IssuerDashboard({
  did,
  creatingDid,
  createDID,
}) {
  const [credentials, setCredentials] =
    useState([]);

  const [statistics, setStatistics] =
    useState({
      total: 0,
      active: 0,
      revoked: 0,
      expired: 0,
    });

  const [loadingCredentials, setLoadingCredentials] =
    useState(true);

  const [issuing, setIssuing] =
    useState(false);

  const [form, setForm] = useState({
    studentEmail: "",
    credentialType:
      "UniversityDegreeCredential",
    course: "",
    university:
      "Koneru Lakshmaiah University",
    graduationYear: "",
    expiresAt: "",
  });

  const [issuerMessage, setIssuerMessage] =
    useState("");

  const [issuerError, setIssuerError] =
    useState("");


  useEffect(() => {
    loadIssuedCredentials();
  }, []);


  async function loadIssuedCredentials() {
    try {

      setLoadingCredentials(true);

      const result =
        await apiRequest(
          "/credentials/issued/me"
        );

      setCredentials(
        result.data?.credentials ||
          result.credentials ||
          []
      );

      setStatistics(
        result.data?.statistics ||
          result.statistics || {
            total: 0,
            active: 0,
            revoked: 0,
            expired: 0,
          }
      );

    } catch (requestError) {

      setIssuerError(
        requestError.message
      );

    } finally {

      setLoadingCredentials(false);

    }
  }


  function updateForm(event) {
    const { name, value } =
      event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }


  async function issueCredential(event) {
    event.preventDefault();

    try {

      setIssuing(true);
      setIssuerMessage("");
      setIssuerError("");

      const payload = {
        studentEmail:
          form.studentEmail,

        credentialType:
          form.credentialType,

        course:
          form.course,

        university:
          form.university,

        graduationYear:
          form.graduationYear,
      };

      if (form.expiresAt) {
        payload.expiresAt =
          new Date(
            `${form.expiresAt}T23:59:59`
          ).toISOString();
      }

      const result =
        await apiRequest(
          "/credentials/issue",
          {
            method: "POST",

            body:
              JSON.stringify(
                payload
              ),
          }
        );

      setIssuerMessage(
        result.message ||
          "Credential issued successfully."
      );

      setForm({
        studentEmail: "",
        credentialType:
          "UniversityDegreeCredential",
        course: "",
        university:
          "Koneru Lakshmaiah University",
        graduationYear: "",
        expiresAt: "",
      });

      await loadIssuedCredentials();

    } catch (requestError) {

      setIssuerError(
        requestError.message
      );

    } finally {

      setIssuing(false);

    }
  }


  async function revokeCredential(
    credentialId
  ) {
    const confirmed =
      window.confirm(
        "Are you sure you want to revoke this credential?"
      );

    if (!confirmed) {
      return;
    }

    try {

      setIssuerMessage("");
      setIssuerError("");

      const result =
        await apiRequest(
          `/credentials/${encodeURIComponent(
            credentialId
          )}/revoke`,
          {
            method: "PUT",

            body: JSON.stringify({
              reason:
                "Revoked by issuer",
            }),
          }
        );

      setIssuerMessage(
        result.message ||
          "Credential revoked successfully."
      );

      await loadIssuedCredentials();

    } catch (requestError) {

      setIssuerError(
        requestError.message
      );

    }
  }


  return (
    <>

      {/* ISSUER DID */}

      <section className="dashboard-card">

        <p className="eyebrow">
          CREDENTIAL ISSUER
        </p>

        <h2>
          🏫 University Issuer
        </h2>

        <p className="muted">
          Issue cryptographically signed
          Verifiable Credentials to students.
        </p>

        {!did ? (

          <div className="empty-state">

            <h3>
              Create your issuer DID
            </h3>

            <p>
              Your DID is required before
              you can issue credentials.
            </p>

            <button
              className="primary-button"
              onClick={createDID}
              disabled={creatingDid}
            >
              {creatingDid
                ? "Creating DID..."
                : "🪪 Create Issuer DID"}
            </button>

          </div>

        ) : (

          <DidCard did={did} />

        )}

      </section>


      {/* STATISTICS */}

      <section className="dashboard-card">

        <p className="eyebrow">
          CREDENTIAL STATISTICS
        </p>

        <h2>
          📊 Issuance Overview
        </h2>

        <div className="profile-grid">

          <div>
            <span className="muted">
              Total
            </span>

            <strong>
              {statistics.total}
            </strong>
          </div>

          <div>
            <span className="muted">
              Active
            </span>

            <strong className="success-text">
              {statistics.active}
            </strong>
          </div>

          <div>
            <span className="muted">
              Revoked
            </span>

            <strong>
              {statistics.revoked}
            </strong>
          </div>

          <div>
            <span className="muted">
              Expired
            </span>

            <strong>
              {statistics.expired}
            </strong>
          </div>

        </div>

      </section>


      {/* ISSUE FORM */}

      <section className="dashboard-card">

        <p className="eyebrow">
          NEW CREDENTIAL
        </p>

        <h2>
          🎓 Issue Verifiable Credential
        </h2>

        <p className="muted">
          The student's registered name and
          email are automatically taken from
          their account.
        </p>

        {issuerMessage && (
          <div className="alert success">
            {issuerMessage}
          </div>
        )}

        {issuerError && (
          <div className="alert error">
            {issuerError}
          </div>
        )}

        <form
          className="form-stack issuer-form"
          onSubmit={issueCredential}
        >

          <label>
            Student Email

            <input
              name="studentEmail"
              type="email"
              value={
                form.studentEmail
              }
              onChange={updateForm}
              placeholder="student@example.com"
              required
            />
          </label>

          <label>
            Credential Type

            <input
              name="credentialType"
              value={
                form.credentialType
              }
              onChange={updateForm}
              placeholder="UniversityDegreeCredential"
              required
            />
          </label>

          <label>
            Course

            <input
              name="course"
              value={form.course}
              onChange={updateForm}
              placeholder="B.Tech Computer Science"
              required
            />
          </label>

          <label>
            University

            <input
              name="university"
              value={
                form.university
              }
              onChange={updateForm}
              placeholder="Koneru Lakshmaiah University"
              required
            />
          </label>

          <label>
            Graduation Year

            <input
              name="graduationYear"
              value={
                form.graduationYear
              }
              onChange={updateForm}
              placeholder="2027"
              inputMode="numeric"
              required
            />
          </label>

          <label>
            Expiration Date

            <span className="muted">
              Optional
            </span>

            <input
              name="expiresAt"
              type="date"
              value={
                form.expiresAt
              }
              onChange={updateForm}
              min={
                new Date()
                  .toISOString()
                  .split("T")[0]
              }
            />
          </label>

          <button
            type="submit"
            className="primary-button"
            disabled={
              issuing ||
              !did ||
              did.status !== "active"
            }
          >
            {issuing
              ? "Signing credential..."
              : "🎓 Issue Credential"}
          </button>

          {!did && (
            <p className="muted">
              Create an issuer DID above
              before issuing credentials.
            </p>
          )}

        </form>

      </section>


      {/* ISSUED CREDENTIALS */}

      <section className="dashboard-card">

        <p className="eyebrow">
          ISSUED CREDENTIALS
        </p>

        <h2>
          📋 Credential Registry
        </h2>

        {loadingCredentials ? (

          <p className="muted">
            Loading issued credentials...
          </p>

        ) : credentials.length === 0 ? (

          <div className="empty-state">

            <h3>
              No credentials issued yet
            </h3>

            <p>
              Issued credentials will appear
              here.
            </p>

          </div>

        ) : (

          <div className="credential-list">

            {credentials.map(
              (credential) => (

                <article
                  className="credential-card"
                  key={
                    credential.credentialId
                  }
                >

                  <div className="credential-card-header">

                    <div>

                      <h3>
                        {
                          credential.credentialType
                        }
                      </h3>

                      <p className="muted">
                        {
                          credential.subject
                            ?.name
                        }
                      </p>

                    </div>

                    <StatusBadge
                      status={
                        credential.status
                      }
                    />

                  </div>


                  <div className="credential-details">

                    <div>
                      <span>
                        Email
                      </span>

                      <strong>
                        {
                          credential.subject
                            ?.email
                        }
                      </strong>
                    </div>

                    <div>
                      <span>
                        Course
                      </span>

                      <strong>
                        {
                          credential.subject
                            ?.course
                        }
                      </strong>
                    </div>

                    <div>
                      <span>
                        University
                      </span>

                      <strong>
                        {
                          credential.subject
                            ?.university
                        }
                      </strong>
                    </div>

                    <div>
                      <span>
                        Graduation
                      </span>

                      <strong>
                        {
                          credential.subject
                            ?.graduationYear
                        }
                      </strong>
                    </div>

                    <div>
                      <span>
                        Issued
                      </span>

                      <strong>
                        {formatDate(
                          credential.issuedAt
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Expires
                      </span>

                      <strong>
                        {formatDate(
                          credential.expiresAt
                        )}
                      </strong>
                    </div>

                  </div>


                  <div className="credential-actions">

                    {credential.status !==
                      "revoked" && (

                      <button
                        className="danger-button"
                        onClick={() =>
                          revokeCredential(
                            credential.credentialId
                          )
                        }
                      >
                        Revoke
                      </button>

                    )}

                  </div>

                </article>

              )
            )}

          </div>

        )}

      </section>

    </>
  );
}


/* =========================================================
   VERIFIER DASHBOARD
   ========================================================= */

function VerifierDashboard({
  did,
  creatingDid,
  createDID,
}) {
  const [holderEmail, setHolderEmail] =
    useState("");

  const [purpose, setPurpose] =
    useState(
      "Academic credential verification"
    );

  const [requestedClaims, setRequestedClaims] =
    useState([
      "name",
      "course",
      "university",
    ]);

  const [requests, setRequests] =
    useState([]);

  const [loadingRequests, setLoadingRequests] =
    useState(true);

  const [requesting, setRequesting] =
    useState(false);

  const [verifyingRequest, setVerifyingRequest] =
    useState("");

  const [message, setMessage] =
    useState("");

  const [error, setError] =
    useState("");


  const availableClaims = [
    {
      key: "name",
      label: "Name",
    },
    {
      key: "email",
      label: "Email",
    },
    {
      key: "course",
      label: "Course",
    },
    {
      key: "university",
      label: "University",
    },
    {
      key: "graduationYear",
      label: "Graduation Year",
    },
  ];


  useEffect(() => {
    loadVerificationRequests();
  }, []);


  async function loadVerificationRequests() {
    try {

      setLoadingRequests(true);
      setError("");

      const result =
        await apiRequest(
          "/verification/requests/verifier/me"
        );

      setRequests(
        result.data?.requests ||
          result.requests ||
          []
      );

    } catch (requestError) {

      setError(
        requestError.message
      );

    } finally {

      setLoadingRequests(false);

    }
  }


  function toggleClaim(claim) {
    setRequestedClaims((current) => {

      if (current.includes(claim)) {
        return current.filter(
          (item) => item !== claim
        );
      }

      return [
        ...current,
        claim,
      ];

    });
  }


  async function createVerificationRequest(
    event
  ) {
    event.preventDefault();

    setMessage("");
    setError("");

    if (!did) {
      setError(
        "Create your verifier DID before requesting verification."
      );
      return;
    }

    if (did.status !== "active") {
      setError(
        "Your verifier DID is not active."
      );
      return;
    }

    if (!holderEmail.trim()) {
      setError(
        "Enter the holder's email address."
      );
      return;
    }

    if (requestedClaims.length === 0) {
      setError(
        "Select at least one claim to verify."
      );
      return;
    }

    try {

      setRequesting(true);

      const result =
        await apiRequest(
          "/verification/request",
          {
            method: "POST",

            body: JSON.stringify({
              holderEmail:
                holderEmail.trim(),

              purpose:
                purpose.trim() ||
                "Academic credential verification",

              requestedClaims,
            }),
          }
        );

      setMessage(
        result.message ||
          "Verification request created successfully."
      );

      setHolderEmail("");

      await loadVerificationRequests();

    } catch (requestError) {

      setError(
        requestError.message
      );

    } finally {

      setRequesting(false);

    }
  }


  async function verifyRequest(
    requestId
  ) {
    try {

      setVerifyingRequest(requestId);
      setMessage("");
      setError("");

      const result =
        await apiRequest(
          "/verification/verify",
          {
            method: "POST",

            body: JSON.stringify({
              requestId,
            }),
          }
        );

      const verification =
        result.data || {};

      if (verification.verified) {

        setMessage(
          "✅ Credential verified successfully. All cryptographic checks passed."
        );

      } else {

        setError(
          verification.reasons?.length
            ? `Verification failed: ${verification.reasons.join(
                " | "
              )}`
            : "Credential verification failed."
        );

      }

      await loadVerificationRequests();

    } catch (requestError) {

      setError(
        requestError.message
      );

    } finally {

      setVerifyingRequest("");

    }
  }


  return (
    <>

      {/* VERIFIER DID */}

      <section className="dashboard-card">

        <p className="eyebrow">
          CREDENTIAL VERIFIER
        </p>

        <h2>
          🏢 Organization Verifier
        </h2>

        <p className="muted">
          Request and verify academic
          credentials presented by holders.
        </p>

        {!did ? (

          <div className="empty-state">

            <h3>
              Create your verifier DID
            </h3>

            <p>
              Your DID identifies the
              organization requesting
              credential verification.
            </p>

            <button
              className="primary-button"
              onClick={createDID}
              disabled={creatingDid}
            >
              {creatingDid
                ? "Creating DID..."
                : "🪪 Create Verifier DID"}
            </button>

          </div>

        ) : (

          <DidCard did={did} />

        )}

      </section>


      {/* CREATE REQUEST */}

      <section className="dashboard-card">

        <p className="eyebrow">
          VERIFICATION REQUEST
        </p>

        <h2>
          🔍 Request Credential Verification
        </h2>

        <p className="muted">
          Ask a holder to present selected
          claims from their Verifiable Credential.
        </p>

        {message && (
          <div className="alert success">
            {message}
          </div>
        )}

        {error && (
          <div className="alert error">
            {error}
          </div>
        )}

        <form
          className="form-stack verifier-form"
          onSubmit={
            createVerificationRequest
          }
        >

          <label>
            Holder Email

            <input
              type="email"
              value={holderEmail}
              onChange={(event) =>
                setHolderEmail(
                  event.target.value
                )
              }
              placeholder="student@example.com"
              required
            />

            <span className="muted">
              Enter the email of the student
              whose credential you want to verify.
            </span>

          </label>


          <label>
            Verification Purpose

            <input
              type="text"
              value={purpose}
              onChange={(event) =>
                setPurpose(
                  event.target.value
                )
              }
              placeholder="Academic credential verification"
              maxLength={200}
              required
            />

          </label>


          <div className="claim-selector">

            <div className="claim-selector-header">

              <div>

                <strong>
                  Requested Claims
                </strong>

                <p className="muted">
                  Select only the information
                  you need to verify.
                </p>

              </div>

              <span className="claim-count">
                {requestedClaims.length} selected
              </span>

            </div>


            <div className="claim-grid">

              {availableClaims.map(
                (claim) => {

                  const selected =
                    requestedClaims.includes(
                      claim.key
                    );

                  return (
                    <label
                      key={claim.key}
                      className={`claim-option ${
                        selected
                          ? "claim-selected"
                          : ""
                      }`}
                    >

                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleClaim(
                            claim.key
                          )
                        }
                      />

                      <span>
                        {claim.label}
                      </span>

                    </label>
                  );
                }
              )}

            </div>

          </div>


          <button
            type="submit"
            className="primary-button"
            disabled={
              requesting ||
              !did ||
              did.status !== "active"
            }
          >
            {requesting
              ? "Creating Request..."
              : "🔍 Send Verification Request"}
          </button>

          {!did && (
            <p className="muted">
              Create your verifier DID above
              before sending a request.
            </p>
          )}

        </form>

      </section>


      {/* REQUEST HISTORY */}

      <section className="dashboard-card">

        <p className="eyebrow">
          REQUEST HISTORY
        </p>

        <h2>
          📋 Verification Requests
        </h2>

        {loadingRequests ? (

          <p className="muted">
            Loading verification requests...
          </p>

        ) : requests.length === 0 ? (

          <div className="empty-state">

            <h3>
              No verification requests
            </h3>

            <p>
              Requests you send to holders
              will appear here.
            </p>

          </div>

        ) : (

          <div className="verification-request-list">

            {requests.map(
              (request) => (

                <article
                  className="verification-request-card"
                  key={
                    request.requestId ||
                    request._id
                  }
                >

                  <div className="verification-request-header">

                    <div>

                      <h3>
                        🔍 Verification Request
                      </h3>

                      <p className="muted">
                        {request.purpose}
                      </p>

                      {request.holder && (
                        <p className="muted">
                          Holder:{" "}
                          <strong>
                            {request.holder.name}
                          </strong>
                          {" "}
                          (
                          {request.holder.email}
                          )
                        </p>
                      )}

                    </div>

                    <RequestStatusBadge
                      status={
                        request.status
                      }
                    />

                  </div>


                  <div className="requested-claims">

                    <span className="muted">
                      Requested claims:
                    </span>

                    <div className="claim-chip-list">

                      {Array.isArray(
                        request.requestedClaims
                      ) &&
                        request.requestedClaims.map(
                          (claim) => (

                            <span
                              className="claim-chip"
                              key={claim}
                            >
                              {formatClaimName(
                                claim
                              )}
                            </span>

                          )
                        )}

                    </div>

                  </div>


                  <div className="credential-details">

                    <div>
                      <span>
                        Request ID
                      </span>

                      <strong>
                        {request.requestId}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Created
                      </span>

                      <strong>
                        {formatDate(
                          request.createdAt
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Expires
                      </span>

                      <strong>
                        {formatDate(
                          request.expiresAt
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Credential
                      </span>

                      <strong>
                        {request.credential
                          ? "Credential Presented"
                          : "Not Presented"}
                      </strong>
                    </div>

                  </div>


                  {/* VERIFY BUTTON */}

                  {request.status ===
                    "approved" && (

                    <div className="credential-actions">

                      <button
                        className="primary-button"
                        disabled={
                          verifyingRequest ===
                          request.requestId
                        }
                        onClick={() =>
                          verifyRequest(
                            request.requestId
                          )
                        }
                      >
                        {verifyingRequest ===
                        request.requestId
                          ? "Verifying Cryptographic Proof..."
                          : "🔐 Verify Credential"}
                      </button>

                    </div>

                  )}


                  {/* VERIFIED */}

                  {request.status ===
                    "verified" && (

                    <VerificationSuccess
                      request={request}
                    />

                  )}


                  {/* FAILED */}

                  {request.status ===
                    "failed" && (

                    <VerificationFailure
                      request={request}
                    />

                  )}

                </article>

              )
            )}

          </div>

        )}

      </section>

    </>
  );
}


/* =========================================================
   VERIFICATION SUCCESS
   ========================================================= */

function VerificationSuccess({
  request,
}) {
  const result =
    request.verificationResult;

  return (
    <div className="verification-result success-result">

      <h3>
        ✅ Credential Verified
      </h3>

      <p>
        The credential presentation passed
        the verification process.
      </p>

      {result?.checkedAt && (
        <p className="muted">
          Checked{" "}
          {formatDate(result.checkedAt)}
        </p>
      )}

      <div className="verification-checks">

        <VerificationCheck
          label="Credential"
          value="Valid"
        />

        <VerificationCheck
          label="Issuer signature"
          value="Valid"
        />

        <VerificationCheck
          label="Holder DID"
          value="Valid"
        />

        <VerificationCheck
          label="Presentation"
          value="Valid"
        />

      </div>

    </div>
  );
}


/* =========================================================
   VERIFICATION FAILURE
   ========================================================= */

function VerificationFailure({
  request,
}) {
  const result =
    request.verificationResult;

  const reasons =
    Array.isArray(result?.reasons)
      ? result.reasons
      : [];

  return (
    <div className="verification-result failure-result">

      <h3>
        ❌ Verification Failed
      </h3>

      <p>
        The credential presentation could
        not be verified.
      </p>

      {reasons.length > 0 && (

        <div className="verification-reasons">

          <strong>
            Verification details
          </strong>

          <ul>
            {reasons.map(
              (reason, index) => (
                <li key={index}>
                  {reason}
                </li>
              )
            )}
          </ul>

        </div>

      )}

    </div>
  );
}


/* =========================================================
   VERIFICATION CHECK
   ========================================================= */

function VerificationCheck({
  label,
  value,
}) {
  return (
    <div className="verification-check">

      <span>
        {label}
      </span>

      <strong>
        {value}
      </strong>

    </div>
  );
}


/* =========================================================
   DID CARD
   ========================================================= */

function DidCard({ did }) {
  return (
    <div className="did-box">

      <div>

        <span className="muted">
          DID
        </span>

        <p className="did-value">
          {did.id || did.did}
        </p>

      </div>


      <div className="profile-grid">

        <div>

          <span className="muted">
            Method
          </span>

          <strong>
            {did.method}
          </strong>

        </div>


        <div>

          <span className="muted">
            Status
          </span>

          <strong>
            {did.status === "active"
              ? "🟢 Active"
              : "🔴 Deactivated"}
          </strong>

        </div>

      </div>

    </div>
  );
}


/* =========================================================
   CREDENTIAL STATUS
   ========================================================= */

function StatusBadge({
  status,
}) {
  const labels = {
    active: "🟢 Active",
    revoked: "🔴 Revoked",
    expired: "🟠 Expired",
  };

  return (
    <span
      className={`status-badge status-${status}`}
    >
      {labels[status] || status}
    </span>
  );
}


/* =========================================================
   REQUEST STATUS
   ========================================================= */

function RequestStatusBadge({
  status,
}) {
  const labels = {
    pending: "🟡 Pending",
    approved: "🔵 Approved",
    rejected: "🔴 Rejected",
    verified: "🟢 Verified",
    failed: "🔴 Failed",
    expired: "🟠 Expired",
  };

  return (
    <span
      className={`status-badge status-${status}`}
    >
      {labels[status] || status}
    </span>
  );
}


/* =========================================================
   CLAIM NAME
   ========================================================= */

function formatClaimName(claim) {
  const labels = {
    name: "Name",
    email: "Email",
    course: "Course",
    university: "University",
    graduationYear: "Graduation Year",
  };

  return labels[claim] || claim;
}