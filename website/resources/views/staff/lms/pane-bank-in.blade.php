{{-- Questions from an Excel file. They are looked at on a page of its own before they are saved, so this form is sent as any other. --}}
<header><div><small class="subj {{ $subject->colour() }}"><i></i>{{ $subject->t('name') }}</small><h2>{{ __('Questions from Excel') }}</h2><small>{{ __('You see what comes in before it is saved.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.bank.import', $subject) }}" enctype="multipart/form-data">@csrf
    <div class="in">
        <p><a class="btn line small" href="{{ route('staff.lms.bank.excel', [$subject, 'empty' => 1]) }}"><x-icon name="down"/>{{ __('Get an empty file') }}</a></p>
        <p class="muted">{{ __('Each question is a row: the question, the right answer, then the others. Columns A, B, C, D with a letter for the right one are read too.') }}</p>
        <label class="fld"><span>{{ __('Excel or CSV file') }}</span><input type="file" name="file" accept=".xlsx,.csv,.txt"></label>
        <label class="fld"><span>{{ __('Or copy the cells from Excel and paste them here') }}</span><textarea name="text" rows="6">{{ old('text') }}</textarea><small>{{ __('With the row of headings.') }}</small></label>
        <h3>{{ __('Where the file does not say') }}</h3>
        @include('learn.parts.bank-place')
    </div>
    <footer><button class="btn">{{ __('Look at the questions') }}</button></footer>
</form>
