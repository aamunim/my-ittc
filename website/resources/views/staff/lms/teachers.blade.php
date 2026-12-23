@extends('staff.layout')
@section('title', __('LMS: teachers'))
@php use App\Support\{Local, Roster}; @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Teachers') }}</h1><p>{{ trans_choice(':n teacher.|:n teachers.', $teachers->count(), ['n' => Local::digits($teachers->count())]) }} {{ __('They do not see Staff only or any fees.') }}</p></div>@if ($teachers->isNotEmpty())<a class="btn line" href="{{ route('staff.lms.teachers.report') }}"><x-icon name="page"/>{{ __("Teachers' work") }}</a>@endif<a class="btn line" href="{{ route('staff.lms.teachers.import') }}" data-pane><x-icon name="folder"/>{{ __('From Excel') }}</a><a class="btn" href="{{ route('staff.lms.teacher.new') }}" data-pane><x-icon name="plus"/>{{ __('New teacher') }}</a></div>
    @php $logins = session('logins') ?? array_filter([session('login')]); @endphp
    @if ($logins)
        <div class="ok" role="status">
            <div>
                @foreach ($logins as [$name, $phone, $password])
                    @php $text = implode("\n", [__('Sign in to ITTC Learn at: :learn', ['learn' => route('learn.login')]), __('Mobile number: :n', ['n' => $phone]), __('First password: :password', ['password' => $password]), __('Please set your own password when you sign in.')]); @endphp
                    <p>{{ __(':login: first password', ['login' => $name]) }} <b class="pass">{{ $password }}</b></p>
                    <p><a class="btn wa" href="https://wa.me/88{{ $phone }}?text={{ rawurlencode($text) }}" target="_blank" rel="noopener">{{ __('Send by WhatsApp') }}</a></p>
                @endforeach
                <p>{{ count($logins) > 1 ? __('They are not shown again, so send them now. Each teacher sets their own password at the first sign-in.') : __('It is not shown again, so tell the teacher now. The teacher sets their own password at the first sign-in.') }}</p>
            </div>
        </div>
    @endif
    @if ($teachers->isEmpty())<p>{{ __('No teachers yet. Add the first one.') }}</p>@endif
    <ul class="cards">
        @foreach ($teachers as $t)
            <li class="box card tch"><a id="t{{ $t->id }}" data-fresh href="{{ route('staff.lms.teacher', $t) }}" data-pane>
                <span class="pers">@include('staff.lms.face', ['name' => $t->t('name'), 'id' => $t->id])<span><b>{{ $t->t('name') }}</b><small>{{ $t->seen_at ? __('Last here: :when', ['when' => Roster::ago($t->seen_at)]) : __('Never here yet') }}</small></span>@unless ($t->is_active)<em class="tag r">{{ __('Cannot enter') }}</em>@endunless</span>
                <span class="subs">@forelse ($t->subjects as $s)<small class="{{ $s->colour() }}"><i></i>{{ $s->t('name') }}</small>@empty<small>{{ __('No subject yet') }}</small>@endforelse</span>
                <span class="nums"><span><b>{{ Local::digits($t->week) }}</b><small>{{ trans_choice('class a week|classes a week', $t->week) }}</small></span><span><b @class(['late' => $t->oldest > 7])>{{ Local::digits($t->papers) }}</b><small>{{ trans_choice('paper to mark|papers to mark', $t->papers) }}</small></span><span><b>{{ Local::digits($t->questions) }}</b><small>{{ trans_choice('question|questions', $t->questions) }}</small></span></span>
            </a></li>
        @endforeach
    </ul>
@endsection
