document.addEventListener('DOMContentLoaded', () => {
  const buttons = [...document.querySelectorAll('.state-button')];
  const liveState = document.querySelector('#live-state');
  const liveMessage = document.querySelector('#live-message');
  const actionStatus = document.querySelector('#action-status');
  const signInForm = document.querySelector('#sign-in-form');
  const emailInput = document.querySelector('#sign-in-email');
  const signInSubmit = document.querySelector('#sign-in-submit');
  const authStatus = document.querySelector('#auth-status');
  const authSession = document.querySelector('#auth-session');
  const authSessionMessage = document.querySelector('#auth-session-message');
  const signOutButton = document.querySelector('#sign-out');
  const emailStorageKey = 'officeSignEmailForSignIn';
  let auth;
  let display;
  let buttonsBusy = false;
  let isCompletingEmailLink = false;

  const setActionStatus = (message, isError = false) => {
    actionStatus.textContent = message;
    actionStatus.dataset.error = String(isError);
  };

  const setAuthStatus = (message, isError = false) => {
    authStatus.textContent = message;
    authStatus.dataset.error = String(isError);
  };

  const setButtonsEnabled = (enabled) => {
    buttons.forEach((button) => {
      button.disabled = !enabled || buttonsBusy;
    });
  };

  const showCurrentState = (data) => {
    const currentButton = buttons.find((button) =>
      button.dataset.text === data.text &&
      button.dataset.servo === String(data.servo)
    );

    buttons.forEach((button) => {
      const isCurrent = button === currentButton;
      button.parentElement.classList.toggle('is-current', isCurrent);
      button.setAttribute('aria-pressed', String(isCurrent));
    });

    liveState.dataset.error = String(data.error === true);
    if (currentButton) {
      const errorNote = data.error === true ? ' · sign reports an error' : '';
      liveMessage.textContent = `Live now: ${data.text}${errorNote}`;
    } else {
      liveMessage.textContent = 'The saved sign state does not match a button.';
    }
  };

  try {
    display = firebase.firestore().doc('states/display');
  } catch (error) {
    console.error('Firebase Firestore initialization failed:', error);
    liveState.dataset.error = 'true';
    liveMessage.textContent = 'Could not connect to Firebase.';
  }

  if (display) {
    display.onSnapshot(
      (snapshot) => {
        if (snapshot.exists) {
          showCurrentState(snapshot.data());
        } else {
          buttons.forEach((button) => {
            button.parentElement.classList.remove('is-current');
            button.setAttribute('aria-pressed', 'false');
          });
          liveMessage.textContent = 'No sign state found in Firestore yet.';
          liveState.dataset.error = 'false';
        }
      },
      (error) => {
        console.error('Firestore listener failed:', error);
        liveState.dataset.error = 'true';
        liveMessage.textContent =
          'Live updates unavailable. Firestore rules must allow reading states/display.';
      }
    );
  }

  try {
    auth = firebase.auth();
  } catch (error) {
    console.error('Firebase Authentication initialization failed:', error);
    setAuthStatus('Sign-in is unavailable. Please try again later.', true);
    signInForm.querySelectorAll('input, button').forEach((control) => {
      control.disabled = true;
    });
    return;
  }

  const persistenceReady = auth
    .setPersistence(firebase.auth.Auth.Persistence.LOCAL)
    .then(() => true)
    .catch((error) => {
      console.error('Could not persist Firebase sign-in:', error);
      setAuthStatus('Could not save your sign-in on this browser.', true);
      return false;
    });

  const completeEmailLinkSignIn = async (email) => {
    signInSubmit.disabled = true;
    setAuthStatus('Completing sign-in…');

    try {
      if (!(await persistenceReady)) {
        throw new Error('Sign-in could not be saved in this browser.');
      }

      await auth.signInWithEmailLink(email, window.location.href);
      window.localStorage.removeItem(emailStorageKey);
      window.history.replaceState({}, document.title, window.location.pathname);
      setAuthStatus('');
    } catch (error) {
      console.error('Email-link sign-in failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      setAuthStatus(`Could not complete sign-in: ${message}`, true);
    } finally {
      signInSubmit.disabled = false;
    }
  };

  signInForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = emailInput.value.trim();
    if (!email) {
      return;
    }

    signInSubmit.disabled = true;
    setAuthStatus(isCompletingEmailLink ? 'Completing sign-in…' : 'Sending sign-in link…');

    try {
      if (!(await persistenceReady)) {
        throw new Error('Sign-in could not be saved in this browser.');
      }

      if (isCompletingEmailLink) {
        await auth.signInWithEmailLink(email, window.location.href);
        window.localStorage.removeItem(emailStorageKey);
        window.history.replaceState({}, document.title, window.location.pathname);
        isCompletingEmailLink = false;
        setAuthStatus('');
      } else {
        window.localStorage.setItem(emailStorageKey, email);
        await auth.sendSignInLinkToEmail(email, {
          url: window.location.origin,
          handleCodeInApp: true,
        });
        setAuthStatus(`Sign-in link sent to ${email}. Open it in this browser to finish signing in.`);
      }
    } catch (error) {
      console.error('Email-link authentication failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      setAuthStatus(`Could not sign in: ${message}`, true);
      if (!isCompletingEmailLink) {
        try {
          window.localStorage.removeItem(emailStorageKey);
        } catch (storageError) {
          console.error('Could not clear the saved sign-in email:', storageError);
        }
      }
    } finally {
      signInSubmit.disabled = false;
    }
  });

  signOutButton.addEventListener('click', async () => {
    signOutButton.disabled = true;
    try {
      await auth.signOut();
      setAuthStatus('You have signed out.');
    } catch (error) {
      console.error('Firebase sign-out failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      authSessionMessage.textContent = `Could not sign out: ${message}`;
    } finally {
      signOutButton.disabled = false;
    }
  });

  auth.onAuthStateChanged(
    (user) => {
      signInForm.hidden = Boolean(user);
      authSession.hidden = !user;
      if (user) {
        authSessionMessage.textContent =
          `Signed in as ${user.email || 'your account'}. Firestore rules decide who can update the sign.`;
      }
      setButtonsEnabled(Boolean(user));
    },
    (error) => {
      console.error('Firebase auth state check failed:', error);
      setAuthStatus('Could not check your sign-in. Please reload and try again.', true);
      setButtonsEnabled(false);
    }
  );

  try {
    isCompletingEmailLink = auth.isSignInWithEmailLink(window.location.href);
    if (isCompletingEmailLink) {
      const savedEmail = window.localStorage.getItem(emailStorageKey);
      signInSubmit.textContent = 'Complete sign-in';
      if (savedEmail) {
        emailInput.value = savedEmail;
        completeEmailLinkSignIn(savedEmail);
      } else {
        setAuthStatus('Enter the email address that received this sign-in link to complete sign-in.');
        emailInput.focus();
      }
    }
  } catch (error) {
    console.error('Could not read the email-link sign-in state:', error);
    setAuthStatus('Could not complete sign-in in this browser. Check its storage settings and try again.', true);
  }

  buttons.forEach((button) => {
    button.addEventListener('click', async () => {
      if (!auth.currentUser || !display) {
        setActionStatus('Sign in before updating the office sign.', true);
        return;
      }

      buttonsBusy = true;
      setButtonsEnabled(true);
      setActionStatus('Updating the sign…');

      try {
        const text = button.dataset.text;
        await display.update({
          error: false,
          lastUpdate: firebase.firestore.FieldValue.serverTimestamp(),
          servo: Number(button.dataset.servo),
          text,
        });
        setActionStatus(`Sign updated to ${text}.`);
      } catch (error) {
        console.error('Firestore update failed:', error);
        const message = error instanceof Error ? error.message : String(error);
        setActionStatus(`Could not update the sign: ${message}`, true);
      } finally {
        buttonsBusy = false;
        setButtonsEnabled(Boolean(auth.currentUser));
      }
    });
  });
});
