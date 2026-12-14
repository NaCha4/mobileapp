export function otpEmail(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw Error('Invalid OTP format')

  const subject = '에리카쉐어 인증 코드'
  const instruction = '인증 코드를 3분 안에 입력하세요.'
  const warning = '코드는 누구에게도 알려주지 마세요.'
  const notice = '요청한 적이 없다면 무시해 주세요.'
  return {
    subject,
    text: `${subject}\n\n${instruction}\n\n${code}\n\n${warning}\n${notice}\n\n에리카쉐어 팀 드림`,
    html: `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${subject}</title>
</head>
<body style="margin:0;background-color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto;">
    <tr>
      <td style="padding:36px 20px;font-family:Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#24272d;word-break:keep-all;">
        <h1 style="margin:0 0 36px;font-size:30px;line-height:40px;letter-spacing:-1.5px;color:#111111;">에리카쉐어</h1>
        <p style="margin:0 0 20px;font-size:17px;line-height:27px;">${instruction}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td dir="ltr" bgcolor="#f3f4f6" style="padding:22px 24px;border-radius:16px;font-family:Arial,sans-serif;font-size:40px;font-weight:700;line-height:48px;letter-spacing:4px;color:#171a21;white-space:nowrap;">${code}</td>
          </tr>
        </table>
        <p style="margin:24px 0 0;font-size:15px;line-height:25px;color:#484f59;">${warning}<br>${notice}</p>
        <p style="margin:36px 0 0;font-size:14px;line-height:22px;color:#69717d;">감사합니다.<br>에리카쉐어 팀 드림</p>
      </td>
    </tr>
  </table>
</body>
</html>`,
  }
}
