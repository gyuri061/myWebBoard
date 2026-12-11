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

//글 목록
router.route('/list{/:page}') // 선택적 파라미터로 page 받기
.get(async(req, res) => {
    let page = Number(req.params.page) || 0; //페이지 받기
    // 변수 설정
    let totalCount = 0; //전체 글의 수
    let pageCount = 5; //페이지 당 글의 수 (수정)
    let totalPage = 0; //전체 페이지 수
    let offset = 0; //페이지의 시작 글 위치
    // db 연결
    let dbConn = require('../db/dbconnect');
    try { 
        //전체 글의 수 조회
        let sql = `select count(*) as cnt from Board`;
        let [results] = await dbConn.query(sql);
        totalCount = results[0].cnt; //전체 글의 수
        totalPage = Math.ceil(totalCount / pageCount); //전체 페이지 수 계산
        if (page < 0) page = 0; //페이지가 0보다 작으면 0으로 설정
        if (page >= totalPage) page = totalPage - 1; //페이지가 전체 페이지 수보다 크면 마지막 페이지로 설정
        offset = page * pageCount; //페이지의 시작 글 위치 계산 
    } catch (err) {
        console.error('전체 글 수 조회 오류:', err);
        return res.status(400).send('전체 글 수 조회 오류');
    }
    // 페이지 글 목록 조회
    try{
        let sql = `select idx, userid, title, reg_date, hit from Board order by idx desc limit ${offset}, ${pageCount}`;
        let [rows] = await dbConn.query(sql);
        return res.render('list', {rows: rows, page: page, totalPage: totalPage});
    } catch (err) {
        console.error(`${page} 페이지 글 목록 조회 오류`, err);
        return res.status(400).send('게시판 목록 조회 오류');
    }


});
//글 상세보기
router.route('/view/:idx')
.get(async(req, res) => {
     let idx = Number(req.params.idx);
     //db 연결
     let deConn = require('../db/dbconnect');
     
     function n12br(str) {
        if (typeof str !== 'string') return str;
        return str.replace(/\n/g, '<br>');
     }

     try{
        let sql = `select * from Board where idx = ${idx}`;
        let [rows] = await deConn.query(sql);
        if( rows.length == 0) 
            return res.status(400).send('글이 존재하지 않습니다.'); //원래는 템플릿 처리
        rows[0].content = n12br(rows[0].content);  //줄바꿈 처리
        return res.render('view', {rows: rows[0]});
     } catch (err) {
        console.error(`${idx} 글번호 조회 오류`, err);
        return res.status(400).send('글 조회 오류');
     }
});
//글 수정
router.route('/edit/:idx')
.get(async(req, res) => {
     let idx = Number(req.params.idx);
     //db 연결
     let deConn = require('../db/dbconnect');

     try{
        let sql = `select * from Board where idx = ${idx}`;
        let [rows] = await deConn.query(sql);
        if( rows.length == 0) 
            return res.status(400).send('글이 존재하지 않습니다.'); //원래는 템플릿 처리
        return res.render('edit', {rows: rows[0]});
     } catch (err) {
        console.error(`${idx} 글 번호 조회 오류`, err);
        return res.status(400).send('글 수정 오류');
     }
})
.post(async(req, res)=> {
    //post data 열기
    const {idx} = req.params;
    const {userid, title, content} = req.body;
    if (!userid || !title || !content) {   //값이 하나라도 빠진게 있으면 참
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
   
    //글 수정
    try { 
        let sql = `UPDATE Board SET title = '${title}', content = '${content}' WHERE idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('edit_res', {error:false, title: title});
    }
    catch (err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('edit_res', {error:true});
        
}
}); 
//글 삭제
router.route('/del/:idx')
.get((req, res) => {
    let idx = req.params.idx;
    return res.render('del', {idx});
})
.post(async(req, res) => {
    let idx = req.params.idx;
     //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
   
    //글 삭제
    try { 
        let sql = `delete from Board WHERE idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('del_res', {error:false});
    }
    catch (err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('del_res', {error:true});
    }
});

module.exports = router;