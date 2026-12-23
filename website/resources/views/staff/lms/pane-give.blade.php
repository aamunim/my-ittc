<header><div><h2>{{ __('Give them schools') }}</h2><small>{{ __('Trainees who have no school yet') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.schools.give') }}" data-send="stay">@csrf
    <div class="in">
        <label class="fld"><span>{{ __('School') }}</span><select name="school_id" required><option value="">{{ __('Choose') }}</option>@foreach ($schools as $s)<option value="{{ $s->id }}" @selected((int) old('school_id') === $s->id)>{{ $s->t('name') }} ({{ App\Support\Local::digits($s->students_count) }})</option>@endforeach</select></label>
        @if ($batches->isEmpty())<p class="muted">{{ __('Every trainee has a school.') }}</p>@else @include('staff.lms.trainee-ticks')@endif
    </div>
    <footer><button class="btn">{{ __('Give this school') }}</button></footer>
</form>
