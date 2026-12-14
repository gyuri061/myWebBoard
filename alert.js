//alert 창을 띄우고 이동하는 공통 함수
//url이 있으면 그 주소로 이동, 없으면 이전 페이지로 돌아감
module.exports = function alertAndGo(res, msg, url) {
    const move = url ? `location.href=${JSON.stringify(url)}` : 'history.go(-1)';
    return res.send(`<script>alert(${JSON.stringify(msg)}); ${move};</script>`);
};