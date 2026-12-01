## 1. Storage and model

- [x] 1.1 Add `token_url`, `scope` and `client_auth` to `open_api_credential` (migration left to the user)
- [x] 1.2 Add the `oauth2` kind to `credential/secret.ts`: columns, encryption of the client secret, decryption, targets and the bearer application
- [x] 1.3 Merge updates in `credential/stored.ts`, refusing the stored secret under a new token URL
- [x] 1.4 Accept it in `input.ts` and show it in `output.ts` and `store/apis.ts`

## 2. Token and calls

- [x] 2.1 Ask for, keep and renew the token in `credential/oauth2.ts`
- [x] 2.2 Apply it when sending a call or upload, retrying once on 401 and masking the token and secret
- [x] 2.3 Apply it to the document's download

## 3. Surfaces

- [x] 3.1 `api_save`'s description and saved line
- [x] 3.2 The `/me/apis` form
- [x] 3.3 The `colofon` skill and the `stack` reference

## 4. Tests

- [x] 4.1 `oauth2.test.ts`, `stored.test.ts`, and the oauth2 cases of `secret`, `input`, `handler` and `executor`
- [x] 4.2 The form model's tests
