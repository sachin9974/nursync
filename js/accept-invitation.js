
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#2456A6">

  <title>Accept Invitation | NurSync</title>

  <link rel="stylesheet" href="css/accept-invitation.css">
</head>

<body>

  <main class="invitation-container">

    <div class="brand">
      <div class="brand-logo">N</div>
      <h2>NurSync</h2>
      <small>LEARN • PRACTISE • GROW</small>
    </div>

    <h1>Accept Your Invitation</h1>

    <p class="description">
      Welcome to NurSync! Create your password to activate
      your Nursing Supervisor account.
    </p>

    <form id="invitation-form">

      <label for="email">Email Address</label>
      <input
        type="email"
        id="email"
        placeholder="Enter your email address"
        required
        autocomplete="email"
      >

      <label for="password">Create Password</label>
      <input
        type="password"
        id="password"
        placeholder="Minimum 8 characters"
        required
        minlength="8"
        autocomplete="new-password"
      >

      <label for="confirm-password">Confirm Password</label>
      <input
        type="password"
        id="confirm-password"
        placeholder="Confirm your password"
        required
        minlength="8"
        autocomplete="new-password"
      >

      <button type="submit" id="submit-button">
        Create Account
      </button>

    </form>

    <div id="message" role="status" aria-live="polite"></div>

    <div class="footer">
      © NurSync | Nursing Management System
    </div>

  </main>

  <script type="module" src="js/accept-invitation.js"></script>

</body>
</html>
