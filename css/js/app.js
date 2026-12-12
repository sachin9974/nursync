
const app = document.getElementById("app");

function initializeApp() {
  if (!app) {
    console.error("NurSync app container not found.");
    return;
  }

  app.innerHTML = `
    <main class="loading-screen">
      <h1>NurSync</h1>
      <p>Hospital Nursing Management System</p>
      <p>Initializing application...</p>
    </main>
  `;
}

initializeApp();
