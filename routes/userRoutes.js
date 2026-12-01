//express 모듈 불러오기
const express = require('express');

//라우터 생성
const router = express.Router();

//라우팅 설정
router.route('/reg')
.get((req, res) => {
    res.render('register');
})
.post(async(req, res) => {
    //post data 열기
    const {userid, passwd, name, email} = req.body;
    if (!userid || !passwd || !name || !email) {   //값이 하나라도 빠진게 있으면 참
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
    //아이디 중복 체크
    try {  //예외처리
        let sql = `SELECT * FROM User WHERE userid ='${userid}'`;    //쿼리 감싸는 건 따옴표 아니고 백틱 (`)
        let [rows] = await dbConn.query(sql);
        if ( rows.length > 0) {   //중복된 아이디가 있으면
            console.error('중복 아이디')
            return res.render('register', {error:true, msg:'이미 사용 중인 아이디 입니다.'});   //중복된 아이디가 있으면 입력했던 값들을 다시 보여
     }
    } catch (err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류')
    }
    //사용자 추가
    try { 
        let sql = `INSERT INTO User VALUES ('${userid}', password('${passwd}'), '${name}', '${email}', now())`;
        let [results] = await dbConn.query(sql);
        console.log('사용자 등록 성공:', results);
        return res.render('register_res', {error:false, name: name});
    }
    catch (err) {
        console.error('사용자 추가 오류:', err);
        return res.status(400).send('사용자 추가 오류');
    }
});


router.route('/login')
.get((req, res) => {
    res.render('login');
})
.post(async(req, res) => {
    //post data 열기
    const {userid, passwd} = req.body;
    if (!userid || !passwd) {   
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
    //사용자 확인
    try {  
        let sql = `SELECT * FROM User WHERE userid ='${userid}'and password = password('${passwd}')`;   //pw 암호문 처리
        let [rows] = await dbConn.query(sql);
        if ( rows.length == 0) {   //중복된 아이디가 있으면
            console.error('로그인 오류')
            return res.render('login_res', {error:true, msg:'아이디 또는 암호가 일치하지 않습니다.'});   //중복된 아이디가 있으면 입력했던 값들을 다시 보여
     }
    console.log('사용자 로그인:', userid);
    let name = rows[0].name;
    //세션에 인증 정보 저장
    req.session.userid = userid;
    req.session.name = name;
    return res.render('login_res', {error:false, name: name});
    } catch (err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류')
    }

});


router.route('/info')
.get((req, res) => {
    //세션에서 인증 정보 얻기
    let userid = req.session.userid;
    let name = req.session.name;
    if (!userid || !name) {
        return res.status(401).send('로그인 후 이용 가능합니다.');
    }
    return res.status(200).send(`사용자 정보: ${userid} / ${name}`);
});

module.exports = router;