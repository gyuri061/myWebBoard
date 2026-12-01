//express 모듈 불러오기
const express = require('express');

//라우터 생성
const router = express.Router();

//라우팅 설정
router.route('/write')
.get((req, res) => {
    res.render('write');
})
.post(async(req, res) => {
const {userid, title, content} = req.body;
    if (!userid || !title || !content) {   //값이 하나라도 빠진게 있으면 참
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
   
    //글 등록
    try { 
        let sql = `INSERT INTO Board VALUES (NULL, '${userid}', '${title}', '${content}',0,now(), '')`;
        let [results] = await dbConn.query(sql);
        console.log('글 등록 완료:', results);
        return res.render('write_res', {error:false, title: title});
    }
    catch (err) {
        console.error('글 등록 오류:', err);
        return res.status(400).send('글 등록 오류');
    }
});

module.exports = router;