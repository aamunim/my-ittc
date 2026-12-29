<?php

namespace App\Http\Controllers\Learn;

use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Chapter;
use App\Models\Learn\Notice;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Support\Bin;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Quizzes and the question bank: for teachers in their subjects, and for staff in all. */
trait SavesQuizzes
{
    protected function saveQuiz(Request $request, Quiz $quiz, Subject $subject): Quiz
    {
        $data = $request->validate([
            'title' => 'required_without:title_en|nullable|string|max:200', 'title_en' => 'nullable|string|max:200', 'batch_id' => ['nullable', Rule::exists('learn_batches', 'id')],
            'opens_at' => 'required|date_format:Y-m-d\TH:i', 'closes_at' => 'required|date_format:Y-m-d\TH:i|after:opens_at',
            'minutes' => 'nullable|integer|between:1,300', 'draws' => 'nullable|integer|between:1,200', 'questions' => 'array|max:300', 'questions.*' => 'integer',
        ], ['title.required_without' => __('Please write the title.'), 'closes_at.after' => __('It must close after it opens.'), 'opens_at.*' => __('Please say when it opens and closes.'), 'closes_at.*' => __('Please say when it opens and closes.')]);
        $begun = $quiz->exists && $quiz->attempts()->exists();
        $ids = BankQuestion::where('subject_id', $subject->id)->whereKey($data['questions'] ?? [])->pluck('id');
        if (! $begun && $ids->isEmpty()) {
            throw ValidationException::withMessages(['questions' => __('Please choose its questions.')]);
        }
        $wasSeen = $quiz->exists && $quiz->is_published;
        if ($begun) {
            // Whose time had run out before this change stays finished.
            Attempt::settle(Attempt::where('quiz_id', $quiz->id));
        }
        DB::transaction(function () use ($quiz, $data, $request, $begun, $subject, $ids) {
            $quiz->fill(['title' => $data['title'] ?? '', 'title_en' => $data['title_en'] ?? null, 'opens_at' => $data['opens_at'], 'closes_at' => $data['closes_at'],
                'tells_now' => $request->boolean('tells_now'), 'counts' => $request->boolean('counts'), 'is_published' => $request->boolean('is_published')]);
            // Once someone has begun, all get the same quiz.
            if (! $begun) {
                $quiz->fill(['subject_id' => $subject->id, 'batch_id' => $data['batch_id'] ?? null, 'minutes' => $data['minutes'] ?? null, 'draws' => $data['draws'] ?? null]);
            }
            $moved = $quiz->isDirty('closes_at');
            $quiz->save();
            if ($begun && $moved) {
                $quiz->endAgain();
            }
            if (! $begun) {
                $quiz->questions()->sync($ids);
            }
        });
        if ($quiz->is_published && ! $wasSeen) {
            $this->tellQuiz($quiz);
        }

        return $quiz;
    }

    protected function tellQuiz(Quiz $quiz): void
    {
        $quiz->load('subject.batches');
        Notice::tell('student', $quiz->students()->pluck('id'), 'quiz', ['name' => $quiz->names(), 'go' => ['quiz', $quiz->id]], "quiz-$quiz->id");
    }

    /** What the quiz's form shows. */
    protected function quizForm(Quiz $quiz, Subject $subject): array
    {
        return ['quiz' => $quiz, 'subject' => $subject, 'begun' => $quiz->exists && $quiz->attempts()->exists(), 'picked' => $quiz->exists ? $quiz->questions()->pluck('learn_bank.id')->all() : [],
            'groups' => BankQuestion::where('subject_id', $subject->id)->with('chapter')->orderBy('id')->get()->sortBy(fn ($q) => $q->chapter ? sprintf('%06d-%06d', $q->chapter->position, $q->chapter->id) : 'z')->groupBy(fn ($q) => $q->chapter?->t('title') ?? __('Without a chapter'))];
    }

    protected function newQuiz(): Quiz
    {
        return new Quiz(['opens_at' => now()->startOfHour(), 'closes_at' => now()->addDays(3)->setTime(20, 0), 'minutes' => 10, 'tells_now' => true, 'counts' => true, 'is_published' => true]);
    }

    /** Who took it, and how many had each question right. */
    protected function quizResults(Quiz $quiz): array
    {
        Attempt::settle($quiz->attempts()->getQuery());
        $all = $quiz->attempts()->with('student')->get();
        $done = $all->whereNotNull('done_at');
        $right = [];
        foreach ($done as $attempt) {
            foreach ($attempt->sheet as $i => $q) {
                $right[$q['id']] ??= ['id' => $q['id'], 'body' => $q['body'], 'asked' => 0, 'right' => 0];
                $right[$q['id']]['asked']++;
                $right[$q['id']]['right'] += ($attempt->answers[$i] ?? null) === $q['right'] ? 1 : 0;
            }
        }

        return ['quiz' => $quiz, 'attempts' => $all->sortByDesc('score'), 'average' => $done->avg(fn ($a) => $a->out_of ? 100 * $a->score / $a->out_of : 0),
            'hard' => collect($right)->map(fn ($r) => $r + ['percent' => (int) round(100 * $r['right'] / $r['asked'])])->sortBy('percent')->values(),
            'missing' => $quiz->students()->whereNotIn('id', $all->pluck('student_id'))->orderBy('code')->get(['id', 'name', 'code'])];
    }

    // ---- the bank

    /** $look gives, for these subjects, the ids to be shown for one word of the address ("look"), or null for all. */
    protected function bankList(Request $request, Builder $subjects, ?callable $look = null): array
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $subjects = (clone $subjects)->with('chapters')->get();
        $of = $subjects->find($request->integer('subject')) ?? ($subjects->count() === 1 ? $subjects->first() : null);

        $chapter = $of?->chapters->find($request->integer('chapter'));
        $in = $of ? [$of->id] : $subjects->modelKeys();
        $only = $look ? $look($in) : null;

        return ['subjects' => $subjects, 'of' => $of, 'chapter' => $chapter?->id, 'words' => $words, 'questions' => BankQuestion::whereIn('subject_id', $in)->with('subject', 'chapter')->withCount('quizzes')
            ->when($chapter, fn ($q) => $q->where('chapter_id', $chapter->id))->when($words !== '', fn ($q) => Panel::like($q, ['body'], $words))
            // Those that are the same stand together.
            ->when($only !== null, fn ($q) => $q->whereKey($only)->when($only, fn ($q) => $q->orderByRaw('case id '.collect($only)->values()->map(fn ($id, $at) => 'when '.(int) $id." then $at")->join(' ').' end')))
            ->latest('id')->paginate(30)->withQueryString()];
    }

    protected function saveBank(Request $request, BankQuestion $question, Subject $subject): void
    {
        $data = $request->validate(['body' => 'required|string|max:2000', 'options' => 'required|array|max:'.BankQuestion::MOST, 'options.*' => 'nullable|string|max:300', 'right' => 'required|integer|min:0', 'why' => 'nullable|string|max:2000', 'chapter_id' => 'nullable|integer'],
            ['body.required' => __('Please write the question.'), 'right.*' => __('Please say which one is right.')]);
        $options = array_map(fn ($o) => trim((string) $o), $data['options']);
        $right = $options[(int) $data['right']] ?? '';
        $rest = array_values(array_filter(Arr::except($options, (int) $data['right']), fn ($o) => $o !== ''));
        if ($right === '' || ! $rest || count(array_unique([$right, ...$rest])) <= count($rest)) {
            throw ValidationException::withMessages(['options' => __('Give at least two different options, and mark the right one.')]);
        }
        $key = BankQuestion::key($data['body'], $right);
        if ((! $question->exists || $key !== BankQuestion::key($question->body, $question->options[0] ?? '')) && BankQuestion::keys($subject->id)->except($question->id)->contains($key)) {
            throw ValidationException::withMessages(['body' => __('This question, with this answer, is in the bank already.')]);
        }
        $question->fill(['fine_at' => null, 'subject_id' => $subject->id, 'chapter_id' => $this->chapter($subject, $data['chapter_id'] ?? null), 'body' => $data['body'], 'options' => [$right, ...$rest], 'why' => $data['why'] ?? null, 'in_practice' => $request->boolean('in_practice')])->save();
    }

    /** Many at once. Returns how many, and how many were there already. All or none: the text stays in the box until every one is right. */
    protected function pasteBank(Request $request, Subject $subject): array
    {
        $data = $request->validate(['many' => 'required|string|max:200000', 'chapter_id' => 'nullable|integer'], ['many.required' => __('Please paste the questions.')]);
        [$good, $bad] = BankQuestion::read($data['many']);
        if ($bad || ! $good) {
            throw ValidationException::withMessages(['many' => __('Please look at question :n: each needs two to six different options, with a star before the right one.', ['n' => Local::digits(implode(', ', array_slice($bad, 0, 10)))])]);
        }
        $chapter = $this->chapter($subject, $data['chapter_id'] ?? null);
        $new = self::news($subject, $good);
        if (! $new) {
            throw ValidationException::withMessages(['many' => __('All of these are in the bank already.')]);
        }
        DB::transaction(fn () => collect($new)->each(fn ($one) => BankQuestion::create($one + ['subject_id' => $subject->id, 'chapter_id' => $chapter, 'in_practice' => $request->boolean('in_practice')])));

        return [count($new), count($good) - count($new)];
    }

    /** Those that are not in the subject's bank yet, each once. */
    protected static function news(Subject $subject, array $some): array
    {
        $seen = BankQuestion::keys($subject->id)->flip()->all();

        return array_values(array_filter($some, function ($one) use (&$seen) {
            $key = BankQuestion::key($one['body'], $one['options'][0]);
            $new = ! isset($seen[$key]);
            $seen[$key] = true;

            return $new;
        }));
    }

    protected function leftOut(int $twice): string
    {
        return $twice ? trans_choice(':n was there already and is left out.|:n were there already and are left out.', $twice, ['n' => Local::digits($twice)]) : '';
    }

    protected function chapter(Subject $subject, ?string $id): ?int
    {
        return $id ? Chapter::where('subject_id', $subject->id)->find($id)?->id : null;
    }

    /** One in a quiz that is not over stays. */
    protected function dropBank(BankQuestion $question): bool
    {
        if (Quiz::going(Quiz::whereHas('questions', fn ($q) => $q->whereKey($question->id)))->exists()) {
            return false;
        }

        Bin::drop($question, 'bank', Str::limit($question->body, 200), $question->subject->t('name'));

        return true;
    }

    protected function dropQuiz(Quiz $quiz): bool
    {
        if ($quiz->attempts()->exists()) {
            return false;
        }
        Bin::drop($quiz, 'quiz', $quiz->t('title'), $quiz->subject->t('name'));

        return true;
    }
}
