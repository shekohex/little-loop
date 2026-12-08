-- Google is only asked who someone is. Forget the tokens it handed out before.
update account set accessToken = null, refreshToken = null, idToken = null,
  accessTokenExpiresAt = null, refreshTokenExpiresAt = null;
