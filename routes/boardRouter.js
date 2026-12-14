//express 모듈 불러오기
const express = require('express');
const multer = require('multer');
const path = require('path');
const boards = require('../boards');
const alertAndGo = require('../alert');

//업로드 폴더 (public 밖에 둬서 주소로 직접 접근하지 못하게 함)
const UPLOAD_DIR = path.join(__dirname, '../uploads');

//올릴 수 있는 파일 종류 (html, svg, js 등 실행될 수 있는 파일은 제외)
const ALLOWED = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.zip', '.docx', '.xlsx', '.pptx', '.hwp'];

const upload = multer({
    storage: multer.diskStorage({
        destination: UPLOAD_DIR,
        filename: (req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase();
            cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + ext);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 5 }, //개당 5MB, 최대 5개
    fileFilter: (req, file, cb) => {
        cb(null, ALLOWED.includes(path.extname(file.originalname).toLowerCase()));
    }
});

//업로드 중 오류(용량 초과 등)를 안내 문구로 처리
function uploadFiles(req, res, next) {
    upload.array('files', 5)(req, res, (err) => {
        if (err) return res.status(400).send('파일은 최대 5개, 개당 5MB까지 올릴 수 있어요.');
        next();
    });
}

//라우터 생성
const router = express.Router();
//로그인 하지 않은 사용자는 로그인 페이지로 이동
router.use((req, res, next) => {
    if (!req.session.userid) return alertAndGo(res, '로그인 후 이용 가능합니다.', '/User/login');
    next();
})

//라우팅 설정

//글 쓰기
router.route('/write')
.get((req, res) => {
    //게시판 종류 확인 (없거나 잘못되면 게시판 선택 화면으로)
    let type = req.query.type;
    if (!boards[type]) return res.redirect('/Board');
    res.render('write', {loginUser: req.session.userid, type: type, boardName: boards[type].name});
})
.post(uploadFiles, async(req, res) => {
    const userid = req.session.userid;
    const {title, content} = req.body;
    const type = req.body.type;
    if (!boards[type]) {
        return alertAndGo(res, '게시판이 올바르지 않습니다.', '/Board');
    }
    if (!userid || !title || !content) {
        return alertAndGo(res, '제목과 내용을 모두 입력해주세요.', '/Board/write?type=' + type);
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');

    //글 등록
    try { 
        let sql = `INSERT INTO Board (userid, title, content, hit, reg_date, reg_ip, board_type)
                   VALUES ('${userid}', '${title}', '${content}', 0, now(), '', '${type}')`;
        let [results] = await dbConn.query(sql);
        console.log('글 등록 완료:', results);

        //첨부파일 저장 (방금 등록된 글 번호: results.insertId)
        for (const f of req.files || []) {
            let name = f.originalname;
            if (!/[^\x00-\xff]/.test(name)) name = Buffer.from(name, 'latin1').toString('utf8');
            const isImage = /\.(jpe?g|png|gif|webp)$/i.test(f.filename) ? 1 : 0;
            await dbConn.query(
                `INSERT INTO BoardFile (board_idx, orig_name, saved_name, is_image, size)
                 VALUES (${results.insertId}, '${name}', '${f.filename}', ${isImage}, ${f.size})`);
        }

        return alertAndGo(res, '글이 정상적으로 등록되었습니다.', '/Board/' + type);
    }
    catch (err) {
        console.error('글 등록 오류:', err);
        return alertAndGo(res, '글 등록 오류입니다.', '/Board/write?type=' + type);
    }
});

//첨부파일 보기, 다운로드
router.route('/file/:id')
.get(async (req, res) => {
    const dbConn = require('../db/dbconnect');
    try {
        const [rows] = await dbConn.query(`SELECT * FROM BoardFile WHERE idx = ${Number(req.params.id)}`);
        if (rows.length === 0) return res.status(404).send('파일이 존재하지 않습니다.');
        const f = rows[0];
        const filePath = path.join(UPLOAD_DIR, f.saved_name);
        res.set('X-Content-Type-Options', 'nosniff');
        if (f.is_image && !req.query.download) {
            //이미지는 화면에 바로 표시
            return res.type(path.extname(f.saved_name)).sendFile(filePath, (err) => {
                if (err && !res.headersSent) res.status(404).send('파일을 찾을 수 없습니다.');
            });
        }
        //그 외 파일은 원래 이름으로 다운로드
        return res.download(filePath, f.orig_name, (err) => {
            if (err && !res.headersSent) res.status(404).send('파일을 찾을 수 없습니다.');
        });
    } catch (err) {
        console.error('파일 조회 오류:', err);
        return alertAndGo(res, '파일 조회 오류');
    }
});

//메인: 게시판 선택
router.route('/')
.get(async(req, res) => {
    let dbConn = require('../db/dbconnect');
    try {
        //게시판별 글 수
        let [counts] = await dbConn.query('select board_type, count(*) as cnt from Board group by board_type');
        let countMap = {};
        for (const c of counts) countMap[c.board_type] = Number(c.cnt);
        return res.render('main', { boards: boards, countMap: countMap, loginUser: req.session.userid });
    } catch (err) {
        console.error('게시판 선택 화면 오류:', err);
        return alertAndGo(res, '게시판 선택 화면 오류');
    }
});

//글 목록 (게시판별)
router.route('/:type{/:page}') // 게시판 종류와 선택적 page
.get(async(req, res, next) => {
    //게시판 종류 확인
    let type = req.params.type;
    if (!boards[type]) return next();

    let page = Number(req.params.page) || 0; //페이지 받기
    // 변수 설정
    let totalCount = 0; //전체 글의 수
    let pageCount = 5; //페이지 당 글의 수
    let totalPage = 0; //전체 페이지 수
    let offset = 0; //페이지의 시작 글 위치
    // db 연결
    let dbConn = require('../db/dbconnect');

    // 검색어, 검색 대상, 정렬 받기 (허용된 값만 사용)
    let q = (req.query.q || '').trim();
    let field = ['all', 'title', 'userid'].includes(req.query.field) ? req.query.field : 'all';
    //익명 게시판은 작성자 검색 불가
    if (boards[type].anonymous && field === 'userid') field = 'all';
    let orderMap = {
        latest:   'b.idx desc',
        oldest:   'b.idx asc',
        likes:    'likeCount desc, b.idx desc',
        comments: 'commentCount desc, b.idx desc',
        hits:     'b.hit desc, b.idx desc'
    };
    let sort = orderMap[req.query.sort] ? req.query.sort : 'latest'; //기본값은 최근순

    // 검색 조건 만들기 (항상 이 게시판의 글만)
    let conds = [`b.board_type = '${type}'`];
    if (q) {
        let like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        if (field === 'title') {
            conds.push(`b.title like '${like}'`);
        } else if (field === 'userid') {
            conds.push(`b.userid like '${like}'`);
        } else {
            conds.push(`(b.title like '${like}' or b.content like '${like}')`);
        }
    }
    let where = 'where ' + conds.join(' and ');

    try { 
        //조건에 맞는 글의 수 조회
        let sql = `select count(*) as cnt from Board b ${where}`;
        let [results] = await dbConn.query(sql);
        totalCount = results[0].cnt;
        totalPage = Math.ceil(totalCount / pageCount);
        if (page >= totalPage) page = totalPage - 1;
        if (page < 0) page = 0;
        offset = page * pageCount;
    } catch (err) {
        console.error('전체 글 수 조회 오류:', err);
        return alertAndGo(res,'전체 글 수 조회 오류');
    }
    // 페이지 글 목록 조회
    try{
        let sql = `select b.idx, b.userid, b.title, b.reg_date, b.hit,
                          (select count(*) from BoardLike l where l.board_idx = b.idx) as likeCount,
                          (select count(*) from BoardComment c where c.board_idx = b.idx) as commentCount
                   from Board b
                   ${where}
                   order by ${orderMap[sort]}
                   limit ${offset}, ${pageCount}`;
        let [rows] = await dbConn.query(sql);

        //익명 게시판이면 작성자를 숨김
        if (boards[type].anonymous) {
            for (const row of rows) row.userid = '익명';
        }
        return res.render('list', {
            rows: rows, page: page, totalPage: totalPage, totalCount: totalCount,
            q: q, field: field, sort: sort,
            type: type, boardName: boards[type].name, anonymous: boards[type].anonymous,
            loginUser: req.session.userid
        });
    } catch (err) {
        console.error(`${page} 페이지 글 목록 조회 오류`, err);
        return alertAndGo(res,'게시판 목록 조회 오류');
    }
});

//글 상세보기
router.route('/view/:idx')
.get(async(req, res) => {
     let idx = Number(req.params.idx);
     let dbConn = require('../db/dbconnect');
     let loginUser = req.session.userid;
     function n12br(str) {
        if (typeof str !== 'string') return str;
        return str.replace(/\n/g, '<br>');
     }
     try{
        const [rows] = await dbConn.query
            (`SELECT * FROM Board WHERE idx = ${idx}`);
        if (rows.length === 0) return res.status(400).send('글이 존재하지 않습니다.');
        //게시판 종류 확인
        const type = boards[rows[0].board_type] ? rows[0].board_type : 'free';

        // 로그인한 사람이 남의 글을 볼 때만, 같은 글은 10분에 한 번만 조회수 증가
        const viewer = req.session.userid;
        if (viewer && rows[0].userid !== viewer) {
            // 마지막 조회가 10분 전이면 시각을 갱신
            const [upd] = await dbConn.query(
             `UPDATE BoardView SET last_view = NOW()
              WHERE board_idx = ${idx} AND userid = '${viewer}' AND last_view <= NOW() - INTERVAL 10 MINUTE`);
            let counted = upd.affectedRows === 1;

            // 처음 보는 글이면 기록을 새로 만듦
            if (!counted) {
             const [ins] = await dbConn.query(
               `INSERT IGNORE INTO BoardView (board_idx, userid, last_view) VALUES (${idx}, '${viewer}', NOW())`);
                counted = ins.affectedRows === 1;
                }

            if (counted) {
            await dbConn.query(`UPDATE Board SET hit = hit + 1 WHERE idx = ${idx}`);
             rows[0].hit += 1; // 지금 화면에도 반영
            }
        }
        rows[0].content = n12br(rows[0].content);  //줄바꿈 처리

        //좋아요 수, 내가 눌렀는지 여부
        const [likes] = await dbConn.query(
            `SELECT COUNT(*) AS cnt, SUM(userid = '${loginUser || ''}') AS mine FROM BoardLike WHERE board_idx = ${idx}`);

        //댓글 목록
        const [comments] = await dbConn.query(
            `SELECT idx, userid, content, DATE_FORMAT(reg_date, '%Y-%m-%d %H:%i:%s') AS reg_date
             FROM BoardComment WHERE board_idx = ${idx} ORDER BY idx`);
       
        //첨부파일 목록
        const [files] = await dbConn.query(
            `SELECT idx, orig_name, is_image, size FROM BoardFile WHERE board_idx=${idx}`);
            //내 글/내 댓글인지 먼저 기록 (수정/삭제 버튼에 사용)
             rows[0].isMine = (rows[0].userid === loginUser);
             for (const c of comments) c.isMine = (c.userid === loginUser);
            //익명 게시판이면 작성자를 숨김
            if (boards[type].anonymous) {
                rows[0].userid = '익명';
                for (const c of comments) c.userid = '익명';
            }

               return res.render('view', {
            rows: rows[0],
            page: Number(req.query.page) || 0,
            loginUser: loginUser,
            likeCount: Number(likes[0].cnt),
            liked: Number(likes[0].mine) > 0,
            comments: comments,
            files: files,
            type: type,
            boardName: boards[type].name,
            anonymous: boards[type].anonymous
        });
    } catch (err) {
       console.error(`${idx} 글번호 조회 오류`, err);
       return alertAndGo(res, '글 조회 오류');
     }
}); 

//좋아요 누르기, 취소
router.route('/like/:idx')
.post(async (req, res) => {
    const userid = req.session.userid;
    const idx = Number(req.params.idx);
    const page = Number(req.query.page) || 0;
    const dbConn = require('../db/dbconnect');
    try {
        const [result] = await dbConn.query(
            `DELETE FROM BoardLike WHERE board_idx = ${idx} AND userid = '${userid}'`);
        if (result.affectedRows === 0) {   //누른 적이 없으면 추가
            await dbConn.query(
                `INSERT IGNORE INTO BoardLike (board_idx, userid) SELECT idx, '${userid}' FROM Board WHERE idx = ${idx}`);
        }
        return res.redirect(`/Board/view/${idx}?page=${page}`);
    } catch (err) {
        console.error('좋아요 오류:', err);
        return alertAndGo(res,'좋아요 오류');
    }
});

//댓글 등록
router.route('/comment/:idx')
.post(async (req, res) => {
    const userid = req.session.userid;
    const idx = Number(req.params.idx);
    const page = Number(req.query.page) || 0;
    const content = (req.body.content || '').trim();
    if (!content || content.length > 500) {
        return res.status(400).send('댓글은 1~500자로 입력해 주세요.');
    }
    const dbConn = require('../db/dbconnect');
    try {
        await dbConn.query(
            `INSERT INTO BoardComment (board_idx, userid, content) SELECT idx, '${userid}', '${content}' FROM Board WHERE idx = ${idx}`);
        return res.redirect(`/Board/view/${idx}?page=${page}`);
    } catch (err) {
        console.error('댓글 등록 오류:', err);
        return alertAndGo(res,'댓글 등록 오류');
    }
});

//댓글 삭제 (본인 것만)
router.route('/comment/del/:idx/:cidx')
.post(async (req, res) => {
    const userid = req.session.userid;
    const idx = Number(req.params.idx);
    const page = Number(req.query.page) || 0;
    const dbConn = require('../db/dbconnect');
    try {
        await dbConn.query(
            `DELETE FROM BoardComment WHERE idx = ${Number(req.params.cidx)} AND board_idx = ${idx} AND userid = '${userid}'`);
        return res.redirect(`/Board/view/${idx}?page=${page}`);
    } catch (err) {
        console.error('댓글 삭제 오류:', err);
        return alertAndGo(res,'댓글 삭제 오류');
    }
});

//글 수정 (본인 것만)
router.route('/edit/:idx')
.get(async(req, res) => {
    const idx = Number(req.params.idx);
    const dbConn = require('../db/dbconnect');
    try {
        const [rows] = await dbConn.query(
            `SELECT * FROM Board WHERE idx = ${idx} AND userid = '${req.session.userid}'`);
        if (rows.length === 0) return alertAndGo(res, '수정 권한이 없거나 글이 없습니다.', '/Board');
        return res.render('edit', {rows: rows[0]});
    } catch (err) {
        console.error('글 조회 오류:', err);
        return alertAndGo(res,'글 수정 오류');
    }
})
.post(async(req, res) => {
    const idx = Number(req.params.idx);
    const {title, content} = req.body;
    if (!title || !content) return alertAndGo(res, '제목과 내용을 모두 입력해주세요.');
    const dbConn = require('../db/dbconnect');
    try {
        const [results] = await dbConn.query(
            `UPDATE Board SET title = '${title}', content = '${content}' WHERE idx = ${idx} AND userid = '${req.session.userid}'`);
        if (results.affectedRows === 0) return alertAndGo(res, '수정 권한이 없거나 글이 없습니다.', '/Board');
        return alertAndGo(res, '글이 수정되었습니다.', '/Board/view/' + idx);
    } catch (err) {
        console.error('글 수정 오류:', err);
        return alertAndGo(res, '글 수정 오류');
    }
});

//글 삭제
router.route('/del/:idx')
.get((req, res) => {
    return res.render('del');
})
.post(async(req, res) => {
    const idx = Number(req.params.idx);
    const userid = req.session.userid;
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');

    //글 삭제
    try {
        //삭제 전에 글이 속한 게시판 확인
        const [found] = await dbConn.query(`SELECT board_type FROM Board WHERE idx = ${idx}`);
        const boardUrl = found.length > 0 ? '/Board/' + found[0].board_type : '/Board';
        const [results] = await dbConn.query(
            `DELETE FROM Board WHERE idx = ${idx} AND userid = '${userid}'`);
        //삭제된 행이 없으면 작성자가 아니거나 글이 없는 경우
        if (results.affectedRows === 0) {
            return alertAndGo(res, '삭제 권한이 없거나 글이 없습니다.', '/Board');
        }

        //댓글과 좋아요도 삭제 (추가한 부분)
        await dbConn.query(`DELETE FROM BoardComment WHERE board_idx = ${idx}`);
        await dbConn.query(`DELETE FROM BoardLike WHERE board_idx = ${idx}`);

        //글 삭제 성공 시
        return alertAndGo(res, '글이 삭제되었습니다.', boardUrl);
    }
    catch (err) {
        console.error('글 삭제 오류:', err);
        return alertAndGo(res, '글 삭제 오류', '/Board');
    }
});

module.exports = router;