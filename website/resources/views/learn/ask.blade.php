@extends('learn.layout')
@section('title', __('Ask a question'))
@section('content')
    @include('learn.parts.back', ['to' => $lesson ? route('learn.lesson', $lesson->id) : route('learn.questions'), 'label' => $lesson ? $lesson->t('title') : __('Questions and answers')])
    <h1>{{ __('Ask a question') }}</h1>
    @if ($faqs)<p class="sub">{{ __('It may be answered already:') }} <a class="lk" href="{{ route('learn.faqs') }}">{{ __('Common questions') }}</a></p>@endif
    <form class="form" method="post" action="{{ route('learn.ask') }}">@csrf
        @if ($lesson)<input type="hidden" name="lesson_id" value="{{ $lesson->id }}">@endif
        <label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id" required><option value="">{{ __('Choose') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $subject) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
        <label class="fld"><span>{{ __('Your question') }}</span><textarea name="body" rows="5" maxlength="2000" required>{{ old('body') }}</textarea></label>
        @if (App\Support\Learn::anonymous())<label class="ck"><input type="checkbox" name="is_anonymous" value="1" @checked(old('is_anonymous'))><span>{{ __('Hide my name from classmates') }}<br><small>{{ __('Your teacher will still see it.') }}</small></span></label>@endif
        <button class="btn blue">{{ __('Send') }}</button>
    </form>
@endsection
