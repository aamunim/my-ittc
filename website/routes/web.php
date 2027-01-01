<?php

use App\Http\Controllers\ContactController;
use App\Http\Controllers\CountController;
use App\Http\Controllers\Learn\AppController as LearnAppController;
use App\Http\Controllers\Learn\AttendanceController;
use App\Http\Controllers\Learn\GradeController;
use App\Http\Controllers\Learn\LoginController as LearnLoginController;
use App\Http\Controllers\Learn\MarkController;
use App\Http\Controllers\Learn\MeetController;
use App\Http\Controllers\Learn\MoveController;
use App\Http\Controllers\Learn\NoticeController;
use App\Http\Controllers\Learn\PanelController as LearnPanelController;
use App\Http\Controllers\Learn\QuestionController;
use App\Http\Controllers\Learn\QuizController;
use App\Http\Controllers\Learn\SubjectController;
use App\Http\Controllers\Learn\TeachingController;
use App\Http\Controllers\Learn\TodayController;
use App\Http\Controllers\Learn\WorkController;
use App\Http\Controllers\SiteController;
use App\Http\Controllers\Staff\AlbumPhotoController;
use App\Http\Controllers\Staff\DraftController;
use App\Http\Controllers\Staff\FaqImportController;
use App\Http\Controllers\Staff\FileController;
use App\Http\Controllers\Staff\InboxController;
use App\Http\Controllers\Staff\Learn\AttendanceController as StaffAttendanceController;
use App\Http\Controllers\Staff\Learn\BankController;
use App\Http\Controllers\Staff\Learn\BinController;
use App\Http\Controllers\Staff\Learn\CareController;
use App\Http\Controllers\Staff\Learn\ChanceController;
use App\Http\Controllers\Staff\Learn\ContentController as LearnContentController;
use App\Http\Controllers\Staff\Learn\DutyController;
use App\Http\Controllers\Staff\Learn\FaqController;
use App\Http\Controllers\Staff\Learn\GradeController as StaffGradeController;
use App\Http\Controllers\Staff\Learn\NoticeController as StaffNoticeController;
use App\Http\Controllers\Staff\Learn\PeopleController as LearnPeopleController;
use App\Http\Controllers\Staff\Learn\QuestionController as StaffQuestionController;
use App\Http\Controllers\Staff\Learn\QuizController as StaffQuizController;
use App\Http\Controllers\Staff\Learn\RecordingController as StaffRecordingController;
use App\Http\Controllers\Staff\Learn\RegisterController;
use App\Http\Controllers\Staff\Learn\ResultController as StaffResultController;
use App\Http\Controllers\Staff\Learn\RoutineController;
use App\Http\Controllers\Staff\Learn\SearchController as LearnSearchController;
use App\Http\Controllers\Staff\Learn\SettingController as LearnSettingController;
use App\Http\Controllers\Staff\Learn\StudyController;
use App\Http\Controllers\Staff\Learn\TaskController;
use App\Http\Controllers\Staff\Learn\TeachingController as StaffTeachingController;
use App\Http\Controllers\Staff\LoginController;
use App\Http\Controllers\Staff\OfficeController;
use App\Http\Controllers\Staff\OfficeLearnController;
use App\Http\Controllers\Staff\PeopleImportController;
use App\Http\Controllers\Staff\RecordController;
use App\Http\Controllers\Staff\ReportController;
use App\Http\Controllers\Staff\RepositoryController;
use App\Http\Controllers\Staff\ReviewImportController;
use App\Http\Controllers\Staff\SettingsController;
use App\Http\Controllers\Staff\StartController;
use App\Http\Controllers\Staff\TrashController;
use App\Http\Controllers\Teachers\LoginController as TeachersLoginController;
use App\Http\Controllers\Teachers\RepositoryController as TeachersRepositoryController;
use App\Http\Middleware\AnswerApp;
use App\Http\Middleware\Beside;
use App\Http\Middleware\CountVisit;
use App\Support\Results;
use Illuminate\Support\Facades\Route;

// Staff only
Route::middleware(['web', AnswerApp::class.':app'])->prefix('staff')->group(function () {
    Route::get('app/door', [OfficeController::class, 'door']);
    Route::get('login', [LoginController::class, 'show'])->name('staff.login');
    Route::post('login', [LoginController::class, 'password']);
    Route::get('login/code', [LoginController::class, 'showCode'])->name('staff.code');
    Route::post('login/code', [LoginController::class, 'code']);
    Route::post('logout', [LoginController::class, 'logout'])->name('staff.logout');
    Route::post('language', [LoginController::class, 'language'])->name('staff.language');

    Route::middleware('staff')->name('staff.')->group(function () {
        Route::get('/', [StartController::class, 'show'])->name('dashboard');
        Route::get('search', [StartController::class, 'search'])->name('search');
        Route::post('teacher', [LoginController::class, 'teacher'])->name('teacher');
        Route::get('app/teacher', [LearnAppController::class, 'teacherOfStaff']);
        // The same work in the MY ITTC app
        Route::controller(OfficeController::class)->prefix('app')->group(function () {
            Route::get('/', 'home');
            Route::get('messages', 'messages');
            Route::get('messages/{message}', 'message')->whereNumber('message');
            Route::post('messages/{message}', 'answered')->whereNumber('message');
            Route::post('slide/order', 'order');
            Route::get('album/{album}', 'album')->whereNumber('album');
            Route::post('album/{album}/photos', 'addPhoto')->whereNumber('album');
            Route::delete('photo/{photo}', 'dropPhoto')->whereNumber('photo');
            Route::controller(OfficeLearnController::class)->prefix('lms')->whereNumber(['recording', 'class', 'post', 'holiday', 'material'])->group(function () {
                Route::get('recordings', 'recordings');
                Route::get('recordings/new', 'recording');
                Route::post('recordings/new', 'saveRecording');
                Route::get('recordings/{recording}', 'changeRecording');
                Route::post('recordings/{recording}', 'saveRecording');
                Route::delete('recordings/{recording}', 'deleteRecording');
                Route::get('recordings/{class}/{day}', 'recordingOfClass');
                Route::post('recordings/{class}/{day}', 'saveRecordingOfClass');
                Route::delete('recordings/{class}/{day}', 'noRecording');
                Route::get('classes', 'classes');
                Route::get('classes/{class}/{day}', 'class');
                Route::post('classes/{class}/{day}', 'saveClass');
                Route::get('moves', 'moves');
                Route::get('moves/{move}', 'move')->whereNumber('move');
                Route::delete('moves/{move}', 'putBack')->whereNumber('move');
                Route::get('meet', 'meet');
                Route::get('meet/rules', 'meetRules');
                Route::post('meet/rules', 'saveMeetRules');
                Route::get('meet/remind', 'meetRemind');
                Route::post('meet/remind', 'sendMeetRemind');
                Route::get('holidays', 'holidays');
                Route::get('holidays/new', 'newHoliday');
                Route::post('holidays/new', 'saveHoliday');
                Route::get('holidays/{holiday}', 'holiday');
                Route::delete('holidays/{holiday}', 'deleteHoliday');
                Route::get('posts', 'posts');
                Route::get('posts/new', 'newPost');
                Route::post('posts/new', 'savePost');
                Route::get('posts/{post}', 'post');
                Route::delete('posts/{post}', 'deletePost');
                Route::get('materials', 'materials');
                Route::get('materials/new', 'material');
                Route::post('materials/new', 'saveMaterial');
                Route::get('materials/{material}', 'material');
                Route::post('materials/{material}', 'saveMaterial');
                Route::delete('materials/{material}', 'deleteMaterial');
            });
            Route::get('{kind}/{id}/edit', 'edit')->whereNumber('id');
            Route::get('{kind}', 'records');
            Route::get('{kind}/new', 'create');
            Route::post('{kind}/new', 'save');
            Route::get('{kind}/{id}', 'edit')->whereNumber('id');
            Route::post('{kind}/{id}', 'save')->whereNumber('id');
            Route::delete('{kind}/{id}', 'delete')->whereNumber('id');
        });
        Route::post('ping', fn () => response()->noContent())->name('ping');
        Route::get('design', [SettingsController::class, 'design'])->name('design');
        Route::put('design', [SettingsController::class, 'saveDesign']);
        Route::get('preview/{design}', [SettingsController::class, 'preview'])->name('preview');
        Route::get('home', [SettingsController::class, 'home'])->name('home');
        Route::put('home', [SettingsController::class, 'saveHome']);
        Route::put('home/preview', [SettingsController::class, 'previewHome'])->name('home.preview');
        Route::whereIn('section', array_keys(config('site.home')))->group(function () {
            Route::get('home/{section}', [SettingsController::class, 'section'])->name('section');
            Route::put('home/{section}', [SettingsController::class, 'saveSection']);
            Route::put('home/{section}/preview', [SettingsController::class, 'previewSection'])->name('section.preview');
        });
        Route::get('settings', [SettingsController::class, 'settings'])->name('settings');
        Route::put('settings', [SettingsController::class, 'saveSettings']);
        Route::post('settings/versions/{version}', [SettingsController::class, 'restore'])->name('settings.restore');
        Route::post('drafts/{subject}', [DraftController::class, 'store'])->name('drafts');
        Route::delete('drafts/{subject}', [DraftController::class, 'destroy']);
        Route::controller(InboxController::class)->prefix('messages')->group(function () {
            Route::get('/', 'index')->name('messages');
            Route::get('replies', 'replies')->name('replies');
            Route::put('replies', 'saveReplies');
            Route::get('{message}', 'show')->whereNumber('message')->name('message');
            Route::put('{message}', 'update')->whereNumber('message');
            Route::delete('{message}', 'destroy')->whereNumber('message');
        });
        Route::get('trash', [TrashController::class, 'index'])->name('trash');
        Route::post('trash/restore', [TrashController::class, 'restore'])->name('trash.restore');
        Route::delete('trash', [TrashController::class, 'destroy']);
        Route::get('files', [FileController::class, 'index'])->name('files');
        Route::delete('files', [FileController::class, 'destroy']);
        Route::get('visits', [ReportController::class, 'visits'])->name('visits');
        Route::get('calendar', [ReportController::class, 'calendar'])->name('calendar');
        Route::get('health', [ReportController::class, 'health'])->name('health');
        Route::post('health', [ReportController::class, 'check']);
        Route::delete('health/crash/{crash}', [ReportController::class, 'forget'])->name('health.forget');
        Route::get('activity', [SettingsController::class, 'activity'])->name('activity');

        Route::get('reviews/import', [ReviewImportController::class, 'show'])->name('reviews.import');
        Route::post('reviews/import', [ReviewImportController::class, 'store']);
        Route::delete('reviews/daily', [ReviewImportController::class, 'stop'])->name('reviews.daily');

        Route::post('upload', [AlbumPhotoController::class, 'upload'])->name('upload');
        Route::post('album/{album}/photos', [AlbumPhotoController::class, 'store'])->name('photos.store');
        Route::put('photos/{photo}', [AlbumPhotoController::class, 'update'])->name('photos.update');
        Route::post('photos/{photo}/picture', [AlbumPhotoController::class, 'replace'])->name('photos.replace');
        Route::delete('photos/{photo}', [AlbumPhotoController::class, 'destroy'])->name('photos.delete');

        Route::controller(RepositoryController::class)->prefix('repository')->name('repo.')->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('{subject}', 'subject')->whereNumber('subject')->name('subject');
            Route::post('{subject}/classes', 'add')->whereNumber('subject')->name('add');
            Route::post('{subject}/remind', 'remind')->whereNumber('subject')->name('remind');
            Route::put('{subject}/order', 'order')->whereNumber('subject')->name('order');
            Route::put('class/{lecture}', 'save')->name('class');
            Route::delete('class/{lecture}', 'delete');
            Route::post('class/{lecture}/files', 'store')->name('store');
            Route::get('class/{lecture}/zip', 'zip')->name('zip');
            Route::post('file/{item}', 'saveItem')->name('item');
            Route::delete('file/{item}', 'deleteItem');
            Route::post('version/{version}', 'use')->name('use');
            Route::delete('version/{version}', 'deleteVersion');
        });

        Route::prefix('lms')->name('lms.')->middleware(Beside::class)->group(function () {
            Route::get('/', [LearnSettingController::class, 'home'])->name('home');
            Route::get('settings', [LearnSettingController::class, 'show'])->name('settings');
            Route::put('settings', [LearnSettingController::class, 'save']);
            Route::post('settings/remind', [LearnSettingController::class, 'remind'])->name('meet.remind');
            Route::get('trainees', [LearnPeopleController::class, 'students'])->name('students');
            Route::post('trainees/fetch', [LearnPeopleController::class, 'fetch'])->name('students.fetch');
            Route::post('trainees/bulk', [LearnPeopleController::class, 'bulk'])->name('students.bulk');
            Route::get('trainees/gone', [LearnPeopleController::class, 'gone'])->name('students.gone');
            Route::delete('trainees/gone', [LearnPeopleController::class, 'dropGone']);
            Route::get('trainees/{student}', [LearnPeopleController::class, 'student'])->name('student');
            Route::put('trainees/{student}', [LearnPeopleController::class, 'exempt'])->name('students.exempt');
            Route::get('attendance', [StaffAttendanceController::class, 'index'])->name('attendance');
            Route::get('attendance/{call}', [StaffAttendanceController::class, 'call'])->whereNumber('call')->name('call');
            Route::put('attendance/{call}', [StaffAttendanceController::class, 'correct'])->whereNumber('call');
            Route::get('attendance/register', [RegisterController::class, 'show'])->name('register');
            Route::get('attendance/register/excel', [RegisterController::class, 'excel'])->name('register.excel');
            Route::controller(CareController::class)->group(function () {
                Route::get('leaves/form/{leave?}', 'leave')->whereNumber('leave')->name('leave');
                Route::post('leaves/form/{leave?}', 'saveLeave')->whereNumber('leave');
                Route::delete('leaves/{leave}', 'deleteLeave')->name('leave.delete');
                Route::post('trainees/{student}/contacts', 'contact')->name('contact');
                Route::delete('contacts/{contact}', 'deleteContact')->name('contact.delete');
            });
            Route::controller(StaffRecordingController::class)->prefix('recordings')->whereNumber('recording')->group(function () {
                Route::get('/', 'index')->name('recordings');
                Route::get('form/{recording?}', 'edit')->name('recording');
                Route::post('form/{recording?}', 'save');
                Route::post('none', 'none')->name('recording.none');
                Route::delete('{recording}', 'delete')->name('recording.delete');
            });
            Route::get('risk', [StaffAttendanceController::class, 'risk'])->name('risk');
            Route::get('today/{class}', [StaffAttendanceController::class, 'today'])->whereNumber('class')->name('today');
            Route::get('search', LearnSearchController::class)->name('search');
            Route::controller(StaffTeachingController::class)->group(function () {
                Route::get('schools', 'index')->name('schools');
                Route::put('schools', 'goal')->name('schools.goal');
                Route::get('schools/give', 'without')->name('schools.give');
                Route::post('schools/give', 'give');
                Route::get('school/{school?}', 'edit')->name('school');
                Route::post('school/{school?}', 'save');
                Route::delete('school/{school}', 'delete')->name('school.delete');
                Route::get('schools/portfolios', 'folios')->name('folios');
                Route::get('portfolios', 'portfolios')->name('portfolios');
                Route::get('portfolio/{student}', 'portfolio')->name('portfolio');
            });
            Route::controller(StaffGradeController::class)->prefix('grades')->group(function () {
                Route::get('/', 'show')->name('grades');
                Route::post('{subject}/{batch}/open', 'open')->name('grades.open');
                Route::get('{subject}/{batch}/import', 'import')->name('grades.import');
                Route::post('{subject}/{batch}/import', 'read');
                Route::get('{subject}/{batch}/excel', 'excel')->name('grades.excel');
                Route::put('{subject}/{batch}', 'save')->name('grades.save');
                Route::get('{subject}/{batch}/publish', 'check')->name('grades.publish');
                Route::post('{subject}/{batch}/publish', 'publish');
                Route::get('{subject}', 'parts')->whereNumber('subject')->name('grades.split');
                Route::put('{subject}', 'split');
            });
            Route::controller(StaffResultController::class)->prefix('results')->group(function () {
                Route::get('sheet', 'sheet')->name('result');
                Route::get('tabulation', 'tabulation')->name('tabulation');
                Route::get('tabulation/{batch}/excel', 'excel')->name('tabulation.excel');
                Route::get('rules', 'rules')->name('rules');
                Route::put('rules', 'saveRules');
                Route::put('{sheet}', 'options')->whereIn('sheet', array_keys(Results::SHEETS))->name('sheet.options');
            });
            Route::controller(StaffQuizController::class)->group(function () {
                Route::get('quizzes', 'index')->name('quizzes');
                Route::get('quizzes/new', 'choose')->name('quiz.new');
                Route::get('quizzes/{quiz}', 'show')->whereNumber('quiz')->name('quiz.show');
                Route::post('quizzes/{quiz}/flip', 'flip')->name('quiz.flip');
                Route::get('quiz/{quiz?}', 'edit')->whereNumber('quiz')->name('quiz');
                Route::post('quiz/{quiz?}', 'save')->whereNumber('quiz');
                Route::delete('quiz/{quiz}', 'delete')->name('quiz.delete');
                Route::get('bank', 'bank')->name('bank');
                Route::get('bank/new', 'choose')->name('bank.new');
                Route::post('bank/bulk', 'bulk')->name('bank.bulk');
                Route::get('bank/{subject}/{question?}', 'question')->whereNumber('subject')->name('bank.question');
                Route::post('bank/{subject}/{question?}', 'saveQuestion')->whereNumber('subject');
                Route::delete('bank/{subject}/{question}', 'deleteQuestion')->name('bank.delete');
            });
            Route::controller(BankController::class)->group(function () {
                Route::get('bank-excel/{subject}', 'excel')->name('bank.excel');
                Route::get('bank-excel/{subject}/import', 'import')->name('bank.import');
                Route::post('bank-excel/{subject}/import', 'read');
                Route::put('bank-excel/{subject}/import', 'keep');
                Route::post('bank-fine/{question}', 'fine')->name('bank.fine');
            });
            Route::controller(ChanceController::class)->group(function () {
                Route::post('tasks/{task}/more', 'task')->name('task.more');
                Route::post('quizzes/{quiz}/more', 'quiz')->name('quiz.more');
                Route::post('quizzes/{quiz}/again', 'again')->name('quiz.again');
                Route::delete('more/{extension}', 'delete')->name('more.delete');
                Route::delete('again/{attempt}', 'noMore')->name('again.delete');
            });
            Route::controller(BinController::class)->group(function () {
                Route::get('trash', 'index')->name('bin');
                Route::post('trash', 'restore')->name('bin.restore');
                Route::delete('trash', 'wipe');
                Route::get('log', 'log')->name('log');
            });
            Route::controller(FaqController::class)->group(function () {
                Route::get('faqs', 'index')->name('faqs');
                Route::get('faqs/form/{faq?}', 'edit')->name('faq');
                Route::post('faqs/form/{faq?}', 'save');
                Route::post('faqs/{faq}/move', 'move')->name('faq.move');
                Route::delete('faqs/{faq}', 'delete')->name('faq.delete');
            });
            Route::controller(StaffQuestionController::class)->group(function () {
                Route::get('questions', 'index')->name('questions');
                Route::get('questions/{question}', 'show')->whereNumber('question')->name('question');
                Route::post('questions/{question}', 'answer')->name('question.answer');
                Route::delete('questions/{question}', 'delete')->name('question.delete');
                Route::delete('answers/{answer}', 'deleteAnswer')->name('answer.delete');
            });
            Route::controller(StaffNoticeController::class)->prefix('notices')->group(function () {
                Route::get('/', 'index')->name('notices');
                Route::post('remind', 'remind')->name('remind');
                Route::get('form/{post?}', 'edit')->name('notice');
                Route::post('form/{post?}', 'save');
                Route::get('{post}', 'show')->whereNumber('post')->name('notice.show');
                Route::delete('{post}', 'delete')->whereNumber('post');
                Route::post('{post}/again', 'again')->name('notice.again');
                Route::post('{post}/back', 'takeBack')->name('notice.back');
            });
            Route::controller(TaskController::class)->group(function () {
                Route::get('tasks', 'index')->name('tasks');
                Route::get('tasks/form/{task?}', 'edit')->name('task');
                Route::post('tasks/form/{task?}', 'save');
                Route::get('tasks/{task}', 'show')->whereNumber('task')->name('task.show');
                Route::get('tasks/{task}/papers', 'zip')->name('task.zip');
                Route::post('tasks/{task}/flip', 'flip')->name('task.flip');
                Route::delete('tasks/{task}', 'delete')->name('task.delete');
                Route::get('papers/{paper}/{file}', 'page')->whereNumber('file')->name('paper.page');
            });
            Route::controller(RoutineController::class)->group(function () {
                Route::get('routine', 'index')->name('routine');
                Route::get('routine/holiday', 'holidays')->name('holiday');
                Route::post('routine/holiday', 'holiday');
                Route::delete('routine/holiday/{holiday}', 'deleteHoliday')->name('holiday.delete');
                Route::get('routine/moves', 'moves')->name('moves');
                Route::delete('routine/moves/{move}', 'putBack')->name('moves.back');
                Route::get('routine/print', 'paper')->name('routine.print');
                Route::get('routine/class/{class?}', 'edit')->name('class');
                Route::post('routine/class/{class?}', 'save');
                Route::delete('routine/class/{class}', 'delete')->name('class.delete');
                Route::post('routine/class/{class}/off', 'off')->name('class.off');
                Route::post('routine/class/{class}/cover', 'cover')->name('class.cover');
                Route::put('routine/class/{class}/move', 'move')->name('class.move');
            });
            Route::controller(StudyController::class)->group(function () {
                Route::get('subjects/{subject}/copy', 'copy')->name('subject.copy');
                Route::post('subjects/{subject}/copy', 'saveCopy');
                Route::get('subjects/{subject}/shown', 'shown')->name('subject.shown');
                Route::post('subjects/{subject}/shown', 'saveShown');
                Route::get('subjects/{subject}/progress', 'progress')->name('subject.progress');
                Route::get('materials/space', 'space')->name('space');
            });
            Route::controller(LearnContentController::class)->group(function () {
                Route::get('subjects', 'subjects')->name('subjects');
                Route::post('subjects', 'saveSubject');
                Route::get('subjects/new', 'newSubject')->name('subject.new');
                Route::post('subjects/order', 'orderSubjects')->name('subjects.order');
                Route::get('subjects/{subject}', 'subject')->name('subject');
                Route::put('subjects/{subject}', 'saveSubject');
                Route::delete('subjects/{subject}', 'deleteSubject');
                Route::get('subjects/{subject}/about', 'aboutSubject')->name('subject.about');
                Route::post('subjects/{subject}/add', 'add')->name('subject.add');
                Route::post('subjects/{subject}/order', 'order')->name('subject.order');
                Route::get('subjects/{subject}/lesson/{lesson}', 'lesson')->name('lesson');
                Route::post('subjects/{subject}/lesson/{lesson?}', 'storeLesson');
                Route::delete('lessons/{lesson}', 'deleteLesson')->name('lesson.delete');
                Route::put('chapters/{chapter}', 'saveChapter')->name('chapter');
                Route::delete('chapters/{chapter}', 'deleteChapter');
                Route::get('materials', 'materials')->name('materials');
                Route::get('materials/form/{material?}', 'material')->name('material');
                Route::post('materials/form/{material?}', 'storeMaterial');
                Route::post('materials/bulk', 'bulk')->name('materials.bulk');
                Route::get('materials/{material}', 'showMaterial')->name('material.show');
                Route::post('materials/{material}/flip', 'flip')->name('material.flip');
                Route::delete('materials/{material}', 'deleteMaterial')->name('material.delete');
                Route::get('files/{file}', 'file')->name('file');
            });
            Route::get('teachers', [LearnPeopleController::class, 'teachers'])->name('teachers');
            Route::post('teachers', [LearnPeopleController::class, 'addTeacher']);
            Route::get('teachers/new', [LearnPeopleController::class, 'newTeacher'])->name('teacher.new');
            Route::controller(DutyController::class)->group(function () {
                Route::get('teachers/report', 'report')->name('teachers.report');
                Route::get('teachers/report/excel', 'excel')->name('teachers.report.excel');
                Route::get('teachers/import', 'import')->name('teachers.import');
                Route::post('teachers/import', 'read');
                Route::put('teachers/import', 'keep');
                Route::get('teachers/import/empty', 'pattern')->name('teachers.empty');
                Route::get('teachers/{teacher}/away', 'away')->name('teacher.away');
                Route::post('teachers/{teacher}/away', 'saveAway');
                Route::get('teachers/{teacher}/hand-over', 'handOver')->name('teacher.hand');
                Route::post('teachers/{teacher}/hand-over', 'saveHandOver');
            });
            Route::get('teachers/{teacher}', [LearnPeopleController::class, 'showTeacher'])->name('teacher');
            Route::put('teachers/{teacher}', [LearnPeopleController::class, 'saveTeacher'])->name('teachers.save');
            Route::post('teachers/{teacher}/password', [LearnPeopleController::class, 'newPassword'])->name('teachers.password');
        });

        Route::prefix('content/faq/import')->controller(FaqImportController::class)->group(function () {
            Route::get('/', 'show')->name('faq.import');
            Route::post('/', 'read');
            Route::post('add', 'store')->name('faq.import.add');
        });
        Route::prefix('content/{kind}/import')->whereIn('kind', ['trainee', 'alumni'])->controller(PeopleImportController::class)->group(function () {
            Route::get('/', 'show')->name('people.import');
            Route::post('/', 'read');
            Route::post('add', 'store')->name('people.import.add');
        });
        Route::prefix('content/{kind}')->name('records.')->controller(RecordController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('new', 'create')->name('create');
            Route::post('/', 'store')->name('store');
            Route::post('bulk', 'bulk')->name('bulk');
            Route::match(['post', 'put'], 'preview', 'preview')->name('preview');
            Route::post('{id}/versions/{version}', 'restore')->whereNumber('id')->name('restore');
            Route::get('{id}', 'edit')->whereNumber('id')->name('edit');
            Route::put('{id}', 'update')->whereNumber('id')->name('update');
            Route::delete('{id}', 'destroy')->whereNumber('id')->name('delete');
        });
    });
});

Route::get('sitemap.xml', [SiteController::class, 'sitemap'])->name('sitemap');
Route::get('robots.txt', [SiteController::class, 'robots']);

// The app's own calls: no session
Route::controller(LearnAppController::class)->prefix('learn/app')->middleware('throttle:learn-app')->group(function () {
    Route::get('/', 'state');
    Route::post('/', 'enter');
    Route::post('teacher', 'teacher');
});

// MY ITTC's panel asks for a batch's subjects and class attendance, for its exams: no session
Route::get('learn/panel/batch', [LearnPanelController::class, 'batch'])->middleware('throttle:learn-app');

// The LMS, in both languages as the public pages are
$learn = function () {
    Route::controller(LearnLoginController::class)->group(function () {
        Route::get('login', 'show')->name('login');
        Route::post('login', 'password');
        Route::post('login/send', 'sendCode')->name('code.send');
        Route::get('login/code', 'showCode')->name('code');
        Route::post('login/code', 'code');
        Route::get('login/password', 'showPassword')->name('password');
        Route::post('login/password', 'savePassword');
        Route::post('logout', 'logout')->name('logout');
    });
    Route::middleware('learn')->group(function () {
        Route::get('/', [TodayController::class, 'show'])->name('today');
        Route::get('routine', [TodayController::class, 'routine'])->name('routine');
        Route::controller(SubjectController::class)->whereNumber(['id', 'subject'])->group(function () {
            Route::get('subjects', 'index')->name('subjects');
            Route::get('subjects/{id}', 'show')->name('subject');
            Route::get('subjects/lesson/{id}', 'lesson')->name('lesson');
            Route::get('subjects/lesson/{id}/file', 'lessonFile')->name('lesson.file');
            Route::get('recordings/{id}', 'recording')->name('recording');
            Route::get('materials', 'materials')->name('materials');
            Route::get('materials/{id}', 'material')->name('material');
            Route::get('materials/{id}/file', 'materialFile')->name('material.file');
        });
        Route::get('news', [LearnAppController::class, 'news'])->name('news');
        Route::get('notices', [QuestionController::class, 'notices'])->name('notices');
        Route::get('notices/{id}', [NoticeController::class, 'show'])->whereNumber('id')->name('notice');
        Route::get('notices/{id}/file', [NoticeController::class, 'file'])->whereNumber('id')->name('notice.file');
        Route::controller(QuestionController::class)->prefix('questions')->whereNumber('id')->group(function () {
            Route::get('/', 'index')->name('questions');
            Route::get('common', 'faqs')->name('faqs');
            Route::get('{id}', 'show')->name('question');
            Route::post('{id}', 'answer')->middleware('throttle:learn')->name('answer');
            Route::get('answer/{id}/voice', 'voice')->name('answer.voice');
        });
        Route::controller(QuizController::class)->whereNumber('id')->group(function () {
            Route::get('quizzes', 'index')->name('quizzes');
            Route::get('quizzes/{id}', 'show')->name('quiz');
        });
        Route::get('marks', [GradeController::class, 'index'])->name('marks');
        Route::get('marks/sheet', [GradeController::class, 'sheet'])->name('sheet');
        Route::controller(TeachingController::class)->prefix('teaching')->whereNumber(['id', 'student'])->group(function () {
            Route::get('/', 'index')->name('teaching');
            Route::get('{id}', 'show')->name('taught');
            Route::get('portfolio/{student?}', 'portfolio')->name('portfolio');
        });
        Route::controller(WorkController::class)->whereNumber(['id', 'file'])->group(function () {
            Route::get('work', 'index')->name('work');
            Route::get('work/{id}', 'show')->name('task');
            Route::get('work/{id}/file', 'file')->name('task.file');
            Route::get('work/paper/{id}/{file}', 'page')->name('paper.page');
        });
        Route::controller(MeetController::class)->prefix('online')->group(function () {
            Route::get('/', 'online')->name('online');
            Route::post('/', 'connect')->middleware('throttle:learn');
            Route::get('go', 'go')->middleware('throttle:learn')->name('online.go');
            Route::post('drop', 'drop')->name('online.drop');
        });
        Route::get('work/paper/{id}/voice', [MarkController::class, 'voice'])->whereNumber('id')->name('paper.voice');
    });
    Route::middleware('learn:student')->group(function () {
        Route::get('attendance', [AttendanceController::class, 'index'])->name('attendance');
        Route::get('attendance/online/{id}', [MeetController::class, 'came'])->whereNumber('id')->name('came');
        Route::post('attendance/online/{id}', [MeetController::class, 'doubt'])->whereNumber('id')->middleware('throttle:learn');
        Route::match(['get', 'post'], 'teaching/edit/{id?}', [TeachingController::class, 'edit'])->whereNumber('id')->name('taught.edit');
        Route::delete('teaching/{id}', [TeachingController::class, 'delete'])->whereNumber('id')->name('taught.delete');
        Route::controller(QuizController::class)->prefix('quizzes')->whereNumber(['id', 'subject'])->group(function () {
            Route::post('{id}/start', 'start')->middleware('throttle:learn')->name('quiz.start');
            Route::post('practice/{subject}', 'practise')->middleware('throttle:learn')->name('practise');
            Route::get('practice/{id}', 'practice')->name('practice');
            Route::post('answers/{id}', 'answer')->middleware('throttle:learn-quiz')->name('answers');
        });
        Route::controller(QuestionController::class)->prefix('questions')->whereNumber('id')->group(function () {
            Route::get('ask', 'ask')->name('ask');
            Route::post('ask', 'ask')->middleware('throttle:learn');
            Route::post('{id}/same', 'same')->name('question.same');
            Route::delete('{id}/mine', 'withdraw')->name('question.withdraw');
        });
        Route::controller(SubjectController::class)->whereNumber('id')->group(function () {
            Route::post('subjects/lesson/{id}/done', 'done')->name('lesson.done');
            Route::put('subjects/lesson/{id}/note', 'note')->name('lesson.note');
            Route::post('materials/{id}/star', 'star')->name('material.star');
        });
        Route::post('work/{id}', [WorkController::class, 'submit'])->whereNumber('id')->middleware('throttle:learn')->name('task.submit');
        Route::post('pay', [TodayController::class, 'pay'])->middleware('throttle:learn')->name('pay');
    });
    Route::middleware('learn:teacher')->group(function () {
        Route::match(['get', 'post'], 'attendance/{class}/{date}', [AttendanceController::class, 'call'])->whereNumber('class')->where('date', '20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])')->name('call');
        Route::match(['get', 'post'], 'routine/{class}/{date}', [TodayController::class, 'link'])->whereNumber('class')->where('date', '20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])')->name('class.link');
        Route::controller(MoveController::class)->whereNumber(['class', 'id'])->where(['date' => '20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])'])->group(function () {
            Route::get('move/{class}/{date}', 'edit')->name('move');
            Route::post('move/{class}/{date}', 'save')->middleware('throttle:learn');
            Route::delete('move/{class}/{date}', 'back')->middleware('throttle:learn');
            Route::get('held/{id}', 'held')->name('held');
            Route::post('held/{id}', 'answer')->middleware('throttle:learn');
        });
        Route::controller(MeetController::class)->whereNumber(['class', 'id'])->where(['date' => '20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])'])->group(function () {
            Route::get('routine/{class}/{date}/live', 'live')->name('live');
            Route::post('routine/{class}/{date}/live', 'end')->middleware('throttle:learn');
            Route::match(['get', 'post'], 'attendance/guest/{id}', 'guest')->name('guest');
        });
        Route::match(['get', 'post'], 'teaching/observe/{student}/{id?}', [TeachingController::class, 'observe'])->whereNumber(['student', 'id'])->name('observe');
        Route::put('marks/{subject}/{batch}', [GradeController::class, 'save'])->whereNumber(['subject', 'batch'])->name('marks.save');
        Route::controller(QuizController::class)->prefix('quizzes')->whereNumber(['id', 'subject'])->group(function () {
            Route::match(['get', 'post'], 'edit/{id?}', 'edit')->name('quiz.edit');
            Route::delete('{id}', 'delete')->name('quiz.delete');
            Route::get('bank', 'bank')->name('bank');
            Route::match(['get', 'post'], 'bank/{subject}/{id?}', 'question')->name('bank.edit');
            Route::delete('bank/{subject}/{id}', 'dropQuestion')->name('bank.delete');
        });
        Route::controller(QuestionController::class)->prefix('questions/{id}')->whereNumber(['id', 'answer'])->group(function () {
            Route::post('pin', 'pin')->name('question.pin');
            Route::post('best/{answer}', 'best')->name('answer.best');
            Route::delete('{answer?}', 'remove')->name('question.remove');
        });
        Route::controller(WorkController::class)->whereNumber('id')->group(function () {
            Route::match(['get', 'post'], 'work/edit/{id?}', 'edit')->name('task.edit');
            Route::delete('work/{id}', 'delete')->name('task.delete');
        });
        Route::controller(MarkController::class)->whereNumber('id')->group(function () {
            Route::get('work/paper/{id}', 'show')->name('paper');
            Route::post('work/paper/{id}', 'save');
            Route::post('work/{id}/publish', 'publish')->name('task.publish');
        });
        Route::controller(SubjectController::class)->whereNumber(['id', 'subject'])->group(function () {
            Route::match(['get', 'post'], 'subjects/{subject}/edit-lesson/{id?}', 'editLesson')->name('lesson.edit');
            Route::match(['get', 'post'], 'subjects/{subject}/edit-material/{id?}', 'editMaterial')->name('material.edit');
            Route::match(['get', 'post'], 'subjects/{subject}/edit-recording/{id?}', 'editRecording')->name('recording.edit');
            Route::delete('subjects/{subject}/no-recording', 'noRecording')->name('recording.none');
        });
    });
};

// The teachers' repository: outside the LMS, with the same sign-in for teachers
$teachers = function () {
    Route::controller(TeachersLoginController::class)->group(function () {
        Route::get('login', 'show')->name('login');
        Route::post('login', 'password');
        Route::get('login/password', 'showPassword')->name('password');
        Route::post('login/password', 'savePassword');
        Route::post('logout', 'logout')->name('logout');
    });
    Route::middleware('teacher')->controller(TeachersRepositoryController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('{subject}', 'subject')->whereNumber('subject')->name('subject');
        Route::get('edit/{what}/{id}', 'edit')->whereIn('what', ['class', 'files', 'item'])->whereNumber('id')->name('edit');
        Route::match(['put', 'post'], 'class/{lecture}', 'save')->name('class');
        Route::post('class/{lecture}/files', 'store')->name('store');
        Route::get('class/{lecture}/zip', 'zip')->name('zip');
        Route::get('file/{version}', 'file')->name('file');
        Route::post('file/{item}', 'saveItem')->name('item');
        Route::delete('file/{item}', 'deleteItem');
        Route::post('version/{version}', 'use')->name('use');
    });
};
Route::middleware('web')->group(function () use ($learn, $teachers) {
    Route::prefix('bn/teachers')->name('bn.teachers.')->middleware(AnswerApp::class)->group($teachers);
    Route::prefix('teachers')->name('teachers.')->middleware(AnswerApp::class)->group($teachers);
    Route::prefix('bn/learn')->name('bn.learn.')->middleware(AnswerApp::class)->group($learn);
    Route::prefix('learn')->name('learn.')->middleware(AnswerApp::class)->group($learn);
    // Google sends them back here, in whichever browser they signed in
    Route::get('learn/google', [MeetController::class, 'back'])->middleware('throttle:learn-app')->name('learn.google');
    Route::post('learn/google', [MeetController::class, 'join'])->middleware('throttle:learn-app');
    Route::get('learn/app/{ticket}', [LearnAppController::class, 'start'])->where('ticket', '[A-Za-z0-9]{48}')->name('learn.app.start');
});

$public = function () {
    // The form needs a session; the other public pages set no cookie.
    Route::middleware('web')->group(function () {
        Route::get('contact', [ContactController::class, 'show'])->name('contact');
        Route::post('contact', [ContactController::class, 'send'])->middleware('throttle:5,10');
    });

    Route::controller(SiteController::class)->group(function () {
        Route::get('/', 'home')->name('home');
        Route::get('about', 'about')->name('about');
        Route::get('search', 'search')->name('search');
        Route::get('gallery', 'gallery')->name('gallery');
        Route::get('gallery/{album}', 'album')->whereNumber('album')->name('album');
        $lists = implode('|', array_column(config('site.lists'), 'path'));
        Route::get('{list}', 'list')->where('list', $lists)->name('list');
        Route::get('{list}/{item}', 'item')->where('list', $lists)->whereNumber('item')->name('item');
        Route::get('{people}', 'people')->where('people', implode('|', array_column(config('site.people'), 'path')))->name('people');
        Route::get('{slug}', 'page')->where('slug', '[a-z0-9-]+')->name('page');
    });
};
// The pages say that they are looked at (js/count.js). No session: it must cost next to nothing.
Route::post('count', CountController::class)->middleware('throttle:count')->name('count');
Route::post('count/app', [CountController::class, 'app'])->middleware('throttle:count');
Route::post('count/crash', [CountController::class, 'crash'])->middleware('throttle:crash');

// The same pages in both languages. Links use the names without "bn.": PageLanguage puts /bn before them.
Route::middleware(CountVisit::class)->group(function () use ($public) {
    Route::prefix('bn')->name('bn.')->group($public);
    Route::group([], $public);
});
