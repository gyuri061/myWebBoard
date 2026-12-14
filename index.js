//환경 변수 불러오기
require('dotenv').config();
// express 모듈 
const express = require('express');
//path 모듈 
const path = require('path');
const crypto = require('crypto');

//서버 생성
const app = express();
//포트 설정
const PORT = Number(process.env.PORT) || 3000;

//뷰 엔진 설정
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

//정적 파일 경로 설정
app.use(express.static(path.join(__dirname, 'public')));

//바디파서
app.use(express.json()); //application/json 파싱
app.use(express.urlencoded({ extended: true })); //application/x-www-form-urlencoded 파싱

//세션 설정
const session = require('express-session');
app.use(session({
    secret: crypto.randomBytes(32).toString('hex'), //세션 암호화 키
    resave: false,
    saveUninitialized: true,
    cookie: {
        maxAge: 1000 * 60 * 60 *24 //세션 유효기간 1일
    }
}));

//루트 경로 접속 시 로그인 여부에 따라 목록 또는 로그인 페이지 이동(추가)
app.get('/', (req, res) => {
    if (req.session.userid) return res.redirect('/Board');
    return res.redirect('/User/login');
})

//라우터 미들웨어 등록
app.use('/User', require('./routes/userRoutes'));
app.use('/Board', require('./routes/boardRouter'));


//서버 실행
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port: ${PORT}`);
});