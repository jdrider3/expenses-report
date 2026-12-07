package api

import "context"

// What GET /api/auth/config says about new people getting an account by signing in with Google.
const (
	signupOff  = "off"  // only the admin creates accounts
	signupOpen = "open" // anyone with a Google account may
	signupFull = "full" // the limit is reached
)

func (a *API) signupState(ctx context.Context) (string, error) {
	if a.Google == nil || a.MaxUsers <= 0 {
		return signupOff, nil
	}
	room, err := a.S.SignupHasRoom(ctx, a.MaxUsers)
	if err != nil {
		return "", err
	}
	if !room {
		return signupFull, nil
	}
	return signupOpen, nil
}
