document.addEventListener('DOMContentLoaded', () => {
  const buttons = [...document.querySelectorAll('.state-button')];
  const liveState = document.querySelector('#live-state');
  const liveMessage = document.querySelector('#live-message');
  const actionStatus = document.querySelector('#action-status');

  const setActionStatus = (message, isError = false) => {
    actionStatus.textContent = message;
    actionStatus.dataset.error = String(isError);
  };

  const showCurrentState = (data) => {
    const currentButton = buttons.find((button) =>
      button.textContent.trim() === data.text &&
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

  let display;
  try {
    display = firebase.firestore().doc('states/display');
  } catch (error) {
    console.error('Firebase initialization failed:', error);
    liveState.dataset.error = 'true';
    liveMessage.textContent = 'Could not connect to Firebase.';
    buttons.forEach((button) => {
      button.disabled = true;
    });
    return;
  }

  buttons.forEach((button) => {
    button.addEventListener('click', async () => {
      buttons.forEach((item) => {
        item.disabled = true;
      });
      setActionStatus('Updating the sign…');

      try {
        const text = button.textContent.trim();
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
        buttons.forEach((item) => {
          item.disabled = false;
        });
      }
    });
  });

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
});
