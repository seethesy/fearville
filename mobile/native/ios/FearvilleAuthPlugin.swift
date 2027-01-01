// Google (and other web) sign-in on iOS through
// ASWebAuthenticationSession. Google blocks OAuth inside WebViews; this sheet
// is Apple's supported sign-in browser and hands the fearville:// callback
// straight back to us, with no "Open in Fearville?" prompt.
//
// JS: Capacitor.Plugins.FearvilleAuth.start({ url }) resolves
//   { url: "fearville://signin?code=…" } or { cancelled: true }.
// Apple has a sheet of its own: FearvilleAuth.apple({ nonce }) resolves
//   { identityToken, code, name } or { cancelled: true }. The page sends the
//   three to the server, which checks them; the app keeps nothing.
// Register it in FearvilleBridgeViewController (see mobile/README.md).

import AuthenticationServices
import Capacitor

@objc(FearvilleAuthPlugin)
public class FearvilleAuthPlugin: CAPPlugin, CAPBridgedPlugin,
    ASWebAuthenticationPresentationContextProviding
{
    public let identifier = "FearvilleAuthPlugin"
    public let jsName = "FearvilleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apple", returnType: CAPPluginReturnPromise),
    ]

    private var session: ASWebAuthenticationSession?
    private var appleCall: CAPPluginCall?
    private var appleSheet: ASAuthorizationController?

    @objc func start(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
            url.scheme == "https"
        else {
            call.reject("An https sign-in URL is required.")
            return
        }
        DispatchQueue.main.async {
            guard self.session == nil else {
                call.reject("Sign-in is already in progress.")
                return
            }
            let session = ASWebAuthenticationSession(
                url: url, callbackURLScheme: "fearville"
            ) { [weak self] callback, error in
                self?.session = nil
                if let callback, FearvilleURLPolicy.authCallback(callback) {
                    call.resolve(["url": callback.absoluteString])
                } else if let error = error as? ASWebAuthenticationSessionError,
                    error.code == .canceledLogin
                {
                    call.resolve(["cancelled": true])
                } else {
                    call.reject(error?.localizedDescription ?? "Sign-in failed.")
                }
            }
            session.presentationContextProvider = self
            // Share Safari's cookies so a player already signed in to Google
            // doesn't have to type their password again.
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Could not open sign-in.")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession)
        -> ASPresentationAnchor
    {
        bridge?.webView?.window ?? ASPresentationAnchor()
    }
    @objc func apple(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty else {
            call.reject("A nonce is required.")
            return
        }
        DispatchQueue.main.async {
            guard self.appleCall == nil else {
                call.reject("Sign-in is already in progress.")
                return
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = nonce
            let sheet = ASAuthorizationController(authorizationRequests: [request])
            sheet.delegate = self
            sheet.presentationContextProvider = self
            self.appleCall = call
            self.appleSheet = sheet
            sheet.performRequests()
        }
    }

    private func endAppleSheet(_ answer: (CAPPluginCall) -> Void) {
        let call = appleCall
        appleCall = nil
        appleSheet = nil
        if let call { answer(call) }
    }
}

extension FearvilleAuthPlugin: ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding
{
    public func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        endAppleSheet { call in
            guard let apple = authorization.credential as? ASAuthorizationAppleIDCredential,
                let token = apple.identityToken.flatMap({ String(data: $0, encoding: .utf8) }),
                let code = apple.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) })
            else {
                call.reject("Apple returned no sign-in.")
                return
            }
            // Apple gives the name only the first time a player signs in.
            let name = [apple.fullName?.givenName, apple.fullName?.familyName]
                .compactMap { $0 }.joined(separator: " ")
            call.resolve(["identityToken": token, "code": code, "name": name])
        }
    }

    public func authorizationController(
        controller: ASAuthorizationController, didCompleteWithError error: Error
    ) {
        endAppleSheet { call in
            if (error as? ASAuthorizationError)?.code == .canceled {
                call.resolve(["cancelled": true])
            } else {
                call.reject(error.localizedDescription)
            }
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController)
        -> ASPresentationAnchor
    {
        bridge?.webView?.window ?? ASPresentationAnchor()
    }
}
