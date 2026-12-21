
// AWS Cognito Configuration
// Matches the API configuration in agr_literature_service
const cognitoConfig = {
    Auth: {
        Cognito: {
            userPoolId: import.meta.env.REACT_APP_COGNITO_USER_POOL_ID,
            userPoolClientId: import.meta.env.REACT_APP_COGNITO_CLIENT_ID,
            // Optional: Only needed if using OAuth/Hosted UI flows (social login, etc.)
            // If COGNITO_DOMAIN is not set, OAuth login will be disabled
            ...(import.meta.env.REACT_APP_COGNITO_DOMAIN && {
                loginWith: {
                    oauth: {
                        domain: import.meta.env.REACT_APP_COGNITO_DOMAIN,
                        scopes: ['openid', 'email', 'profile'],
                        redirectSignIn: [window.location.origin + '/'],
                        redirectSignOut: [window.location.origin + '/'],
                        responseType: 'code'
                    }
                }
            })
        }
    }
};

export { cognitoConfig };
