@extends('staff.layout')
@section('title', $school->exists ? $school->t('name') : __('New school'))
@php use App\Support\Local; $picked = old('_token') ? array_map('intval', (array) old('students', [])) : null; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.schools') }}">Practice Teaching</a></p>
    <h1>{{ $school->exists ? $school->t('name') : __('New school') }}</h1>
    <form method="post" action="{{ route('staff.lms.school', array_filter([$school->id])) }}" data-guard>@csrf
        <div class="box lms">
            <div class="pair"><div class="field"><label for="name">{{ __('Name of the school') }}</label><input id="name" name="name" value="{{ old('name', $school->name) }}" maxlength="200" required></div><div class="field"><label for="name_en">{{ __('In English') }}</label><input id="name_en" name="name_en" value="{{ old('name_en', $school->name_en) }}" maxlength="200"></div></div>
            <div class="pair"><div class="field"><label for="address">{{ __('Address') }}</label><input id="address" name="address" value="{{ old('address', $school->address) }}" maxlength="300"></div><div class="field"><label for="teacher">{{ __('Observing teacher') }}</label><select id="teacher" name="teacher_id"><option value="">{{ __('Not decided yet') }}</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $school->teacher_id) === $t->id)>{{ $t->t('name') }}</option>@endforeach</select></div></div>
        </div>
        <h2>{{ __('Trainees') }}</h2><p>{{ __('Tick those who will teach at this school. Someone at another school moves here when ticked.') }}</p>
        @foreach ($batches as $name => $students)<details class="box lms" @if ($students->contains(fn ($s) => $school->exists && $s->school_id === $school->id) || $batches->count() === 1) open @endif><summary>{{ $name }} ({{ Local::digits($students->count()) }})</summary>
            @foreach ($students as $s)<label class="check"><input type="checkbox" name="students[]" value="{{ $s->id }}" @checked($picked ? in_array($s->id, $picked) : $school->exists && $s->school_id === $school->id)><span>{{ $s->name }} <small>{{ collect([Local::digits($s->code), $s->school_id && $s->school_id !== $school->id ? $s->school->t('name') : null, $s->taught_count ? __('Classes: :taughtcount, observed: :o', ['taughtcount' => Local::digits($s->taught_count), 'o' => Local::digits($s->observed_count)]) : null])->filter()->join(', ') }}</small> @if ($s->taught_count)<a href="{{ route('staff.lms.portfolio', $s) }}" target="_blank">{{ __('Portfolio') }}</a>@endif</span></label>@endforeach</details>@endforeach
        <div class="save"><button class="btn">{{ __('Save') }}</button></div>
    </form>
    @if ($school->exists)<form method="post" action="{{ route('staff.lms.school.delete', $school) }}" data-ask="{{ __('Delete the school? The trainees\' diaries stay.') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the school') }}</button></form>@endif
@endsection
