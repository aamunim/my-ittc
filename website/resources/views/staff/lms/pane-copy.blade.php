{{-- The whole subject once more, for a new session. --}}
@php use App\Support\Local; $n = fn ($x) => ['n' => Local::digits($x)];
    $parts = ['materials' => [__('Course materials'), trans_choice(':n material|:n materials', $has['materials'], $n($has['materials']))], 'tasks' => [__('Assignments'), trans_choice(':n assignment|:n assignments', $has['tasks'], $n($has['tasks'])).', '.__('hidden at first')],
        'bank' => [__('Question bank and quizzes'), trans_choice(':n question|:n questions', $has['bank'], $n($has['bank'])).', '.__('Quizzes').' '.Local::digits($has['quizzes']).', '.__('hidden at first')]];
    $parts = array_filter($parts, fn ($key) => $has[$key] || ($key === 'bank' && $has['quizzes']), ARRAY_FILTER_USE_KEY); @endphp
<header>@include('staff.lms.face', ['colourOf' => $subject])<div><h2>{{ __('Copy for a new session') }}</h2><small>{{ $subject->t('name') }}, {{ trans_choice(':n lesson|:n lessons', $has['lessons'], $n($has['lessons'])) }}</small></div></header>
<form method="post" action="{{ route('staff.lms.subject.copy', $subject) }}" data-send>@csrf
    <div class="in">
        <p class="muted">{{ __('The lessons, their order and the teachers come along. What the trainees did, their papers and marks stay with the old one.') }}</p>
        <label class="fld"><span>{{ __('Name (Bangla)') }}</span><input name="name" value="{{ old('name', $subject->name) }}" maxlength="200"></label>
        <label class="fld"><span>{{ __('Name (English)') }}</span><input name="name_en" value="{{ old('name_en', $subject->name_en) }}" maxlength="200"></label>
        <div class="fld picks"><span>{{ __('For which batches') }}</span>@foreach ($batches as $b)<label class="check"><input type="checkbox" name="batches[]" value="{{ $b->id }}"> {{ $b->label() }}</label>@endforeach<small>{{ __('With none chosen, all batches see it.') }}</small></div>
        @if ($parts)<div class="fld picks"><span>{{ __('What comes along') }}</span>@foreach ($parts as $key => [$name, $about])<label class="check"><input type="checkbox" name="what[]" value="{{ $key }}" checked><span>{{ $name }}<small>{{ $about }}</small></span></label>@endforeach</div>@endif
        @if ($first)<label class="fld"><span>{{ __('First day of the new session (optional)') }}</span><input type="date" name="begins"><small>{{ __('The first date in the old one is :day. All dates move by as many days. Without a day the lessons are open at once.', ['day' => Local::date($first)]) }}</small></label>@endif
    </div>
    <footer><button class="btn">{{ __('Make the copy') }}</button></footer>
</form>
